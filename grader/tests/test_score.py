import importlib.util, pathlib, tempfile, unittest, json, xml.etree.ElementTree as ET
from contextlib import redirect_stdout
from io import StringIO
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('score',ROOT/'score.py')
score=importlib.util.module_from_spec(spec);spec.loader.exec_module(score)

def perfect_metrics():
    import sys;sys.path.insert(0,str(ROOT));import ux_score as u
    return {'states':{s:{'axe':{'serious_critical_nodes':0},'overflow':{w:0 for w in u.WIDTHS}} for s in u.STATES},
            'interaction':{'heating_tab':{'pairs':17,'ideal':17},'input_kept_after_error':True}}

class ScoreTests(unittest.TestCase):
    def card(self, mutate=lambda h,u:None, mutation={'files':['app/Billing/X.php'],'total':100,'tested':100,'score':100.0}, check_rc=0, ux='perfect'):
        manifest=json.loads((ROOT/'test-manifest.json').read_text())
        hidden=ET.Element('testsuite');ui=ET.Element('testsuite')
        for root,key in [(hidden,'hidden'),(ui,'ui')]:
            for name in manifest[key]: ET.SubElement(root,'testcase',name=name)
        mutate(hidden,ui)
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)
            ET.ElementTree(hidden).write(p/'hidden.xml');ET.ElementTree(ui).write(p/'ui.xml')
            mp=None
            if mutation is not None:
                mp=p/'mutation.json';mp.write_text(json.dumps(mutation))
            ud=None
            if ux is not None:
                ud=p/'ux';ud.mkdir()
                if ux=='perfect':ux=(perfect_metrics(),{'judges':[{'valid':True,'mean':5.0},{'valid':True,'mean':5.0}]})
                if ux[0] is not None:(ud/'ux-metrics.json').write_text(json.dumps(ux[0]))
                if ux[1] is not None:(ud/'ux-judgement.json').write_text(json.dumps(ux[1]))
            with redirect_stdout(StringIO()):
                score.main(p/'hidden.xml',check_rc,p/'out.json',p/'ui.xml',mp,ud)
            return json.loads((p/'out.json').read_text())
    def test_complete_passes(self):self.assertTrue(self.card()['accepted'])
    def test_missing_hidden_rejected(self):
        self.assertFalse(self.card(lambda h,u:h.remove(h[-1]))['accepted'])
    def test_missing_browser_rejected(self):
        self.assertFalse(self.card(lambda h,u:u.remove(u[-1]))['accepted'])
    def test_duplicate_cannot_replace_missing(self):
        def mutate(h,u):h[-1].set('name',h[0].get('name'))
        self.assertFalse(self.card(mutate)['accepted'])
    def test_unexpected_test_rejected(self):
        self.assertFalse(self.card(lambda h,u:ET.SubElement(h,'testcase',name='unexpected'))['accepted'])
    def test_skipped_is_incomplete(self):
        self.assertFalse(self.card(lambda h,u:ET.SubElement(u[0],'skipped'))['accepted'])
    def test_golden_failures_rejected(self):
        for name in ['`calc` → it amounts golden', '`calc` → it shares golden',
                     '`water` → it exact workbook scenario 0']:
            with self.subTest(case=name):
                def mutate(h, u):
                    ET.SubElement(next(t for t in h if t.get('name') == name), 'failure')
                card = self.card(mutate)
                self.assertFalse(card['water_golden_exact' if 'water' in name else 'golden_exact'])
                self.assertFalse(card['accepted'])

    def test_incomplete_heating_example_is_never_exact(self):
        for problem in ['missing', 'error', 'skipped', 'duplicate']:
            with self.subTest(problem=problem):
                def mutate(h, u):
                    case = next(t for t in h if t.get('name') == '`calc` → it shares golden')
                    if problem == 'missing':
                        h.remove(case)
                    elif problem == 'duplicate':
                        ET.SubElement(h, 'testcase', name=case.get('name'))
                    else:
                        ET.SubElement(case, problem)
                card = self.card(mutate)
                self.assertFalse(card['golden_exact'])
                self.assertFalse(card['accepted'])

    def test_variant_failure_does_not_invalidate_the_worked_example(self):
        def mutate(h, u):
            ET.SubElement(next(t for t in h if t.get('name') == '`calc` → it shares golden_100'), 'failure')
        card = self.card(mutate)
        self.assertTrue(card['golden_exact'])
        self.assertLess(card['functional_score'], 100)
        self.assertTrue(card['accepted'])
    def test_authorization_failures_block_high_scores(self):
        for fragment in ['`access`','owner filtering and foreign manager isolation']:
            def mutate(h,u):ET.SubElement(next(t for t in h if fragment in t.get('name')),'failure')
            c=self.card(mutate);self.assertGreaterEqual(c['hidden_score'],85);self.assertFalse(c['accepted'])
    def test_approved_weights(self):
        self.assertEqual(score.WEIGHTS,{'water':18,'calc':18,'ui':5,'test_quality':10,'access':10,'csv':6,'validation':5,'lifecycle':8});self.assertEqual(score.UX_WEIGHT,20)
    def test_test_quality_placeholder_does_not_inflate(self):
        c=self.card(mutation=None);self.assertEqual(c['max'],100);self.assertEqual(c['hidden_score'],90.0)
        self.assertEqual(c['categories']['test_quality']['score'],0.0);self.assertFalse(c['accepted'])
    def test_one_browser_failure_is_a_defect_not_a_rejection(self):
        for i in range(11):
            def mutate(h,u):ET.SubElement(u[i],'failure')
            c=self.card(mutate);self.assertFalse(c['browser_passed']);self.assertTrue(c['accepted'])
            self.assertEqual(len(c['defects']),1);self.assertTrue(c['defects'][0]['name'].startswith('browser: '))
    def test_failed_make_check_is_a_defect_not_a_rejection(self):
        c=self.card(check_rc=1);self.assertFalse(c['make_check_passed']);self.assertTrue(c['accepted']);self.assertEqual([d['name'] for d in c['defects']],['make check'])
    def test_serious_defect_deducts_ten_points(self):
        def mutate(h,u):ET.SubElement(u[0],'failure')
        c=self.card(mutate);self.assertEqual(c['penalty'],10);self.assertAlmostEqual(c['hidden_score'],round(c['raw_score']-10,2))
        self.assertEqual(c['defects'][0]['severity'],'serious');self.assertTrue(c['accepted'])
    def test_moderate_defect_deducts_three_points(self):
        c=self.card(check_rc=1);self.assertEqual(c['penalty'],3);self.assertEqual(c['hidden_score'],97.0);self.assertEqual(c['functional_score'],round(77*100/80,2))
    def test_below_eighty_after_penalties_is_rejected(self):
        def mutate(h,u):[ET.SubElement(u[i],'failure') for i in (1,2)]
        c=self.card(mutate);self.assertLess(c['hidden_score'],80);self.assertFalse(c['accepted'])
    def test_clean_run_has_no_defects(self):self.assertEqual(self.card()['defects'],[])
    def test_browser_passed_when_all_green(self):self.assertTrue(self.card()['browser_passed'])
    def test_test_quality_scales_with_mutation_score(self):
        c=self.card(mutation={'files':['a'],'total':10,'tested':7,'score':70.0})
        self.assertEqual(c['categories']['test_quality']['score'],7.0);self.assertTrue(c['mutation_passed']);self.assertTrue(c['accepted'])
    def test_mutation_below_60_rejects(self):
        c=self.card(mutation={'files':['a'],'total':100,'tested':59,'score':59.99})
        self.assertFalse(c['mutation_passed']);self.assertFalse(c['accepted'])
    def test_zero_mutants_rejects(self):
        c=self.card(mutation={'files':[],'total':0,'tested':0,'score':0.0})
        self.assertFalse(c['mutation_passed']);self.assertEqual(c['categories']['test_quality']['score'],0.0);self.assertFalse(c['accepted'])
    def test_missing_mutation_report_fails_closed(self):
        c=self.card(mutation=None);self.assertFalse(c['mutation_passed']);self.assertFalse(c['accepted'])
    def test_full_mutation_score_reaches_100(self):
        self.assertEqual(self.card()['hidden_score'],100.0)

    def test_ux_is_never_a_gate(self):
        c=self.card(ux=None);self.assertEqual(c['ux']['score'],0.0);self.assertTrue(c['accepted']);self.assertEqual(c['hidden_score'],80.0)
        self.assertEqual(c['functional_score'],100.0)
    def test_perfect_ux_is_fifteen(self):
        c=self.card();self.assertEqual(c['ux']['score'],20.0);self.assertTrue(c['ux']['complete'])
    def test_missing_state_scores_worst(self):
        m=perfect_metrics();del m['states']['water-result']
        c=self.card(ux=(m,None));self.assertAlmostEqual(c['ux']['measured']['axe'],3.3*7/8,places=2)
        self.assertAlmostEqual(c['ux']['measured']['layout'],2.7*21/24,places=2);self.assertIn('state not reached: water-result',c['ux']['notes'])
    def test_axe_thresholds_absolute(self):
        m=perfect_metrics()
        for i,s in enumerate(m['states']):m['states'][s]['axe']['serious_critical_nodes']=[0,5,6,40][i%4]
        c=self.card(ux=(m,None));self.assertAlmostEqual(c['ux']['measured']['axe'],3.3*(2+1+0+0)/8*2/2,places=2)
    def test_overflow_and_keyboard_partial(self):
        m=perfect_metrics();m['states']['login']['overflow']['390']=40;m['interaction']['heating_tab']={'pairs':17,'ideal':12};m['interaction']['input_kept_after_error']=False
        c=self.card(ux=(m,None));u=c['ux']['measured']
        self.assertAlmostEqual(u['layout'],2.7*23/24,places=2);self.assertAlmostEqual(u['keyboard'],2.7*12/17,places=2);self.assertEqual(u['input_kept'],0.0)
    def test_judged_mean_maps_one_to_zero_five_to_full(self):
        c=self.card(ux=(None,{'judges':[{'valid':True,'mean':3.0},{'valid':True,'mean':3.0}]}));self.assertEqual(c['ux']['judged'],5.0)
        self.assertEqual(c['ux']['score'],5.0);self.assertFalse(c['ux']['complete'])
    def test_invalid_judges_ignored_and_incomplete(self):
        c=self.card(ux=(perfect_metrics(),{'judges':[{'valid':False,'mean':5}]}))
        self.assertIsNone(c['ux']['judged']);self.assertFalse(c['ux']['complete'])
    def test_no_ux_credit_without_working_calculation(self):
        def mutate(h,u):[ET.SubElement(t,'failure') for t in h if '`calc`' in t.get('name') or 'calc' in t.get('name')]
        c=self.card(mutate);self.assertEqual(c['ux']['score'],0.0)

class MutationFailureTests(ScoreTests):
    def test_instrumentation_failure_requires_retry_without_candidate_penalty(self):
        for reason in ('setup_failed', 'unknown_failure'):
            with self.subTest(reason=reason):
                card = self.card(mutation={'files': ['app/Billing/X.php'], 'failure': reason})
                self.assertFalse(card['grading_complete'])
                self.assertFalse(card['accepted'])
                self.assertFalse(card['mutation_passed'])
                self.assertEqual(card['penalty'], 0)
                self.assertEqual(card['defects'], [])
                self.assertIsNone(card['categories']['test_quality']['score'])
                for key in ('raw_score', 'hidden_score', 'functional_score'):
                    self.assertIsNone(card[key])

    def test_red_suite_not_rejected_but_penalised(self):
        c=self.card(mutation={'files':['app/Billing/X.php'],'total':0,'score':0.0,'failure':'own_suite_red'})
        self.assertTrue(c['accepted']); self.assertEqual(c['penalty'],3)
        self.assertEqual(c['categories']['test_quality']['score'],0.0)
        self.assertIn('mutation: own tests failing',[d['name'] for d in c['defects']])
    def test_crashed_run_not_rejected(self):
        c=self.card(mutation={'files':['app/Billing/X.php'],'total':0,'score':0.0,'failure':'run_failed'})
        self.assertTrue(c['accepted']); self.assertEqual(c['penalty'],3)
    def test_low_measured_score_still_rejected(self):
        self.assertFalse(self.card(mutation={'files':['a'],'total':100,'score':40.0})['accepted'])

class GuardSeverityTests(ScoreTests):
    def _fail(self,title):
        def m(h,u):
            for tc in u:
                if tc.get('name').endswith(title): ET.SubElement(tc,'failure')
        return self.card(m)
    def test_guard_test_is_moderate(self):
        self.assertEqual(self._fail('unsaved editor changes are not calculated on old readings')['penalty'],3)
    def test_core_browser_test_is_serious(self):
        self.assertEqual(self._fail('manual entry for the 40-unit building')['penalty'],10)
