import type {Config} from 'tailwindcss';

export default {
  darkMode: ['class'],
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    container: {
      center: true,
      padding: {
        DEFAULT: '0.75rem',
        sm: '1.5rem',
        lg: '2rem',
      },
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        body: ['var(--font-inter)', 'Inter', 'sans-serif'],
        headline: ['var(--font-space-grotesk)', 'Space Grotesk', 'sans-serif'],
        code: ['monospace'],
      },
      transitionTimingFunction: {
        morphic: 'cubic-bezier(0.4, 0, 0.2, 1)',
      },
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))',
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      keyframes: {
        'accordion-down': {
          from: {
            height: '0',
          },
          to: {
            height: 'var(--radix-accordion-content-height)',
          },
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)',
          },
          to: {
            height: '0',
          },
        },
        'fade-in': {
          'from': { opacity: '0' },
          'to': { opacity: '1' },
        },
        'width-grow': {
          '0%': { width: '0%' },
          '100%': { width: '100%' },
        },
        'fade-out': {
          'from': { opacity: '1', transform: 'scale(1)' },
          'to': { opacity: '0', transform: 'scale(0.95)' },
        },
        'splash-fade-out': {
          '0%': { opacity: '1' },
          '80%': { opacity: '1' },
          '100%': { opacity: '0', visibility: 'hidden' },
        },
        'splash-logo-pulse': {
          '0%': { transform: 'scale(0.8)', opacity: '0' },
          '40%': { transform: 'scale(1.05)', opacity: '1' },
          '60%': { transform: 'scale(1)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        'splash-text-fade-in': {
          '0%': { opacity: '0' },
          '50%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'capsule-in': {
          '0%': {
            opacity: '0',
            transform: 'translate3d(0, -26px, 0) scale(0.84)',
            filter: 'blur(6px)',
          },
          '65%': {
            opacity: '1',
            transform: 'translate3d(0, 3px, 0) scale(1.015)',
            filter: 'blur(0px)',
          },
          '100%': {
            opacity: '1',
            transform: 'translate3d(0, 0, 0) scale(1)',
            filter: 'blur(0px)',
          },
        },
        'capsule-out': {
          '0%': {
            opacity: '1',
            transform: 'translate3d(0, 0, 0) scale(1)',
            filter: 'blur(0px)',
          },
          '100%': {
            opacity: '0',
            transform: 'translate3d(0, -26px, 0) scale(0.84)',
            filter: 'blur(6px)',
          },
        },
        'capsule-shrink': {
          '0%': { transform: 'scaleX(1)' },
          '100%': { transform: 'scaleX(0)' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'fade-in': 'fade-in 1.5s ease-in-out',
        'width-grow': 'width-grow 5s linear forwards',
        'fade-out': 'fade-out 0.3s ease-in-out forwards',
        'splash-fade-out': 'splash-fade-out 2s ease-in-out forwards',
        'splash-logo-pulse': 'splash-logo-pulse 2s cubic-bezier(0.5, 0, 0.1, 1) forwards',
        'splash-text-fade-in': 'splash-text-fade-in 2s ease-in-out forwards',
        'capsule-in': 'capsule-in 0.42s cubic-bezier(0.22, 1, 0.36, 1) both',
        'capsule-out': 'capsule-out 0.3s cubic-bezier(0.4, 0, 0.2, 1) forwards',
        'capsule-shrink': 'capsule-shrink 3.6s linear forwards',
      },
    },
  },
  plugins: [
    require('tailwindcss-animate'), 
    require('tailwind-scrollbar'),
    require('@tailwindcss/typography')
  ],
} satisfies Config;
