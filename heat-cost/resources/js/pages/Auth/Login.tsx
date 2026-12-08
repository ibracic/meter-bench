import { Head, useForm } from '@inertiajs/react';
import { Button, Center, Paper, PasswordInput, Stack, TextInput, Title } from '@mantine/core';
import type { FormEvent } from 'react';

export default function Login() {
    const form = useForm({ email: '', password: '' });

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.post('/login', { onFinish: () => form.reset('password') });
    };

    return (
        <Center mih="100vh" bg="gray.0">
            <Head title="Log in" />
            <Paper w={360} p="xl" withBorder shadow="sm">
                <form onSubmit={submit}>
                    <Stack>
                        <Title order={3}>Log in</Title>
                        <TextInput
                            label="Email"
                            name="email"
                            value={form.data.email}
                            onChange={(e) => form.setData('email', e.currentTarget.value)}
                            error={form.errors.email}
                            autoFocus
                        />
                        <PasswordInput
                            label="Password"
                            name="password"
                            value={form.data.password}
                            onChange={(e) => form.setData('password', e.currentTarget.value)}
                            error={form.errors.password}
                        />
                        <Button type="submit" loading={form.processing}>
                            Log in
                        </Button>
                    </Stack>
                </form>
            </Paper>
        </Center>
    );
}
