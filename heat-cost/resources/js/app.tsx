import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';

import { createInertiaApp } from '@inertiajs/react';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { createRoot } from 'react-dom/client';
import type { ComponentType } from 'react';

import { theme } from './theme';

createInertiaApp({
    title: (title) => (title ? `${title} · Heat Cost Allocation` : 'Heat Cost Allocation'),
    resolve: (name) => {
        const pages = import.meta.glob<{ default: ComponentType }>('./pages/**/*.tsx', { eager: true });
        const page = pages[`./pages/${name}.tsx`];
        if (!page) {
            throw new Error(`Page not found: ${name}`);
        }
        return page;
    },
    setup({ el, App, props }) {
        createRoot(el).render(
            <MantineProvider theme={theme}>
                <Notifications />
                <App {...props} />
            </MantineProvider>,
        );
    },
});
