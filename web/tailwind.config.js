/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#2563EB',
          dark: '#1D4ED8',
          bright: '#3B82F6',
          light: '#DBEAFE',
        },
        secondary: {
          DEFAULT: '#14B8A6',
          dark: '#0D9488',
          light: '#CCFBF1',
        },
        navy: '#172554',
        ink: '#141416',
        canvas: '#F7F7F5',
        tray: '#EEEEEA',
        surface: '#F7F7F5',
        muted: '#5C5C58',
        studio: {
          app: '#09090B',
          window: '#0F0F12',
          card: '#141417',
          elevated: '#1C1C20',
          border: '#27272A',
        },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        sans: ['Inter', '"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        card: '28px',
        sheet: '24px',
        panel: '18px',
        tile: '14px',
        row: '12px',
      },
      boxShadow: {
        soft: '0 1px 2px rgba(0, 0, 0, 0.04), 0 12px 32px -6px rgba(0, 0, 0, 0.08)',
        card: '0 1px 2px rgba(0, 0, 0, 0.04), 0 6px 20px -4px rgba(0, 0, 0, 0.05)',
        elevated: '0 20px 50px -12px rgba(0, 0, 0, 0.18)',
      },
    },
  },
  plugins: [],
};
