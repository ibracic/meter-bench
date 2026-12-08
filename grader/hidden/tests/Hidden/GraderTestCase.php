<?php

namespace Tests\Hidden;

use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;

/**
 * Base class for the hidden grader. Talks to the app only through the HTTP
 * contract in TASK.md and the seeded data, never through candidate classes.
 */
abstract class GraderTestCase extends BaseTestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    protected string $seeder = DatabaseSeeder::class;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public static function scenario(string $name): array
    {
        static $all = null;
        $all ??= json_decode(file_get_contents(__DIR__.'/scenarios.json'), true);
        foreach ($all as $s) {
            if ($s['name'] === $name) {
                return $s;
            }
        }
        throw new \RuntimeException("Unknown scenario $name");
    }

    public function buildingId(string $name): int
    {
        return (int) DB::table('buildings')->where('name', $name)->value('id');
    }

    /** @return array<string,int> label => unit id */
    public function unitIds(string $building): array
    {
        return DB::table('units')->where('building_id', $this->buildingId($building))
            ->orderBy('id')->pluck('id', 'label')->map(fn ($id) => (int) $id)->all();
    }

    public function as(string $email): static
    {
        $user = \App\Models\User::where('email', $email)->firstOrFail();

        return $this->actingAs($user);
    }

    public static function managerOf(string $building): string
    {
        return match ($building) {
            'Example building 1' => 'manager.building1@example.com',
            'Example building 3' => 'manager.building3@example.com',
            default => 'manager.building2@example.com',
        };
    }

    public static function ok(TestResponse $r): bool
    {
        return $r->status() >= 200 && $r->status() < 400;
    }

    /** Create a period as the building's manager and return its route key. */
    public function createPeriod(string $building, string $total = '1000.00', ?int $pct = 70, array $extra = []): string
    {
        $data = array_merge([
            'name' => 'Heating January 2026',
            'starts_on' => '2026-01-01',
            'ends_on' => '2026-01-31',
            'total_cost' => $total,
        ], $pct === null ? [] : ['consumption_share_percent' => $pct], $extra);

        $r = $this->as(self::managerOf($building))
            ->post('/buildings/'.$this->buildingId($building).'/billing-periods', $data);
        expect(self::ok($r))->toBeTrue('create period failed with status '.$r->status());

        $location = $r->headers->get('Location') ?? '';
        expect(preg_match('#/billing-periods/([^/?\#]+)#', $location, $m))->toBe(1, "no period in redirect '$location'");

        return $m[1];
    }

    /** Build the readings payload for a scenario-style label map. */
    public function readingsPayload(string $building, array $readings): array
    {
        $ids = $this->unitIds($building);
        $out = [];
        foreach ($readings as $label => $r) {
            $out[] = is_string($r)
                ? ['unit_id' => $ids[$label], 'missing_reason' => $r]
                : ['unit_id' => $ids[$label], 'allocators' => $r];
        }

        return $out;
    }

    public function putReadings(string $period, string $building, array $readings, ?string $email = null): TestResponse
    {
        return $this->as($email ?? self::managerOf($building))
            ->putJson("/billing-periods/$period/readings", ['readings' => $this->readingsPayload($building, $readings)]);
    }

    public function csvFor(string $building, string $template): string
    {
        foreach ($this->unitIds($building) as $label => $id) {
            $template = str_replace('{'.$label.'}', (string) $id, $template);
        }

        return $template;
    }

    public function importCsv(string $period, string $csv, string $email): TestResponse
    {
        $file = UploadedFile::fake()->createWithContent('readings.csv', $csv);

        return $this->as($email)->post("/billing-periods/$period/readings/import", ['file' => $file], ['Accept' => 'application/json']);
    }

    public function calculate(string $period, string $email): TestResponse
    {
        return $this->as($email)->postJson("/billing-periods/$period/calculate");
    }

    public function close(string $period, string $email): TestResponse
    {
        return $this->as($email)->postJson("/billing-periods/$period/close");
    }

    /** Inertia props of the period page. */
    public function props(string $period, string $email): array
    {
        $r = $this->as($email)->get("/billing-periods/$period");
        $r->assertOk();
        $page = $r->viewData('page');
        expect($page['component'] ?? null)->toBe('BillingPeriods/Show');

        return json_decode(json_encode($page['props']), true);
    }

    /** @return array<int,array> results as list; unwraps a {data: [...]} resource wrapper. */
    public function results(string $period, string $email): ?array
    {
        $results = $this->props($period, $email)['results'] ?? null;
        if (is_array($results) && array_key_exists('data', $results) && ! array_is_list($results)) {
            $results = $results['data'];
        }

        return $results;
    }

    /** Full manager flow for a scenario; returns period key. */
    public function runScenario(string $name, bool $viaCsv = false): string
    {
        $s = self::scenario($name);
        $manager = self::managerOf($s['building']);
        $period = $this->createPeriod($s['building'], $s['total_cost'], $s['consumption_share_percent']);
        $r = $viaCsv
            ? $this->importCsv($period, $this->csvFor($s['building'], $s['csv']), $manager)
            : $this->putReadings($period, $s['building'], $s['readings']);
        expect(self::ok($r))->toBeTrue('readings failed with status '.$r->status().': '.substr($r->getContent(), 0, 300));
        $c = $this->calculate($period, $manager);
        expect(self::ok($c))->toBeTrue('calculate failed with status '.$c->status());

        return $period;
    }

    /** Compare results to scenario expectations; $fields selects which fields. */
    public function assertResults(string $name, string $period, array $fields, ?string $email = null, ?array $onlyLabels = null): void
    {
        $s = self::scenario($name);
        $ids = $this->unitIds($s['building']);
        $labels = $onlyLabels ?? array_keys($ids);
        $results = $this->results($period, $email ?? self::managerOf($s['building']));
        expect($results)->toBeArray()->toHaveCount(count($labels));

        $expectedIds = array_values(array_map(fn ($l) => $ids[$l], $labels));
        sort($expectedIds);
        expect(array_map(fn ($r) => (int) $r['unit_id'], $results))->toBe($expectedIds, 'results must be ordered by unit id');

        $byId = array_flip($ids);
        foreach ($results as $row) {
            $label = $byId[(int) $row['unit_id']];
            $exp = $s['expected'][$label];
            foreach ($fields as $f) {
                expect(array_key_exists($f, $row))->toBeTrue("missing field $f");
                $actual = $row[$f];
                if ($f === 'amount_cents') {
                    expect(is_int($actual))->toBeTrue("amount_cents must be an integer for $label");
                }
                expect($actual)->toBe($exp[$f], "$name/$label/$f");
            }
        }
    }
}
