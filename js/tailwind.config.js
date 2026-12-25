// js/tailwind.config.js

tailwind.config = {
    darkMode: 'class',
    theme: {
        extend: {
            fontFamily: {
                sans: ['"Segoe UI"', '"Selawik"', '"Helvetica Neue"', 'sans-serif'],
                light: ['"Segoe UI Light"', '"Segoe UI"', '"Selawik Light"', 'sans-serif'],
                semilight: ['"Segoe UI Semilight"', '"Segoe UI"', '"Selawik Semilight"', 'sans-serif'],
                mono: ['"Consolas"', '"Monaco"', 'monospace'],
            },
            colors: {
                wp: {
                    blue: '#2d89ef',
                    dark: '#1d1d1d',
                    gray: '#999999',
                    lightgray: '#f0f0f0',
                    red: '#ff0000ff',
                }
            },
            transitionTimingFunction: {
                // WinJS animation library curve. Page motion lives in metro.js.
                'metro': 'cubic-bezier(0.1, 0.9, 0.2, 1)',
            }
        }
    }
}
