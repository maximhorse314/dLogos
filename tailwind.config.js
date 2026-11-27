const { TYPOGRAPHY_TOKENS } = require('./components/ui/atoms/typography/tokens/typography');

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
    './pages/**/*.{ts,tsx}',
    // The App Router tree. This glob used to be absent (and a comment here said
    // `./app/**` was dead) — true until the App Router nomination page added
    // the directory. Without it that route renders completely unstyled: Tailwind
    // never scans those files, so none of their class names reach the output.
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './prototypes/**/*.{ts,tsx}',
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        /**
         * DELPHI REPAINT (d11) — the app's neutrals are the delphi register's
         * warm paper + violet-tinted ink, not Tailwind's cool blue-greys.
         *
         * These override Tailwind's stock `white` and `gray`, which ~12,500
         * utility uses across the app resolve through. Remapping here repaints
         * every surface at once instead of editing each call site, and keeps
         * one source of truth: no component invents a neutral.
         *
         * The ramp preserves Tailwind's LIGHTNESS progression step for step
         * (so every existing contrast pair keeps its relationship) and shifts
         * only hue/temperature. Endpoints are the delphi tokens themselves:
         * 950 is delphi's dark paper (#0e0b16), 100 its light surface.
         * Stock values kept alongside for review:
         *   50 #f9fafb · 100 #f3f4f6 · 200 #e5e7eb · 300 #d1d5db · 400 #9ca3af
         *   500 #6b7280 · 600 #4b5563 · 700 #374151 · 800 #1f2937
         *   900 #111827 · 950 #030712 · white #ffffff
         */
        white: "#faf7f2",
        gray: {
          50: "#faf7f2",
          100: "#f4eee6",
          200: "#e7ded2",
          300: "#d3c9bd",
          400: "#a096ab",
          /* 500 is THEME-AWARE, and it is the only step that has to be.
             It is the app's muted-text workhorse (1,369 of its 1,411 uses are
             `text-gray-500`), and ~130 of those carry no `dark:` variant, so
             one value has to be legible on warm paper AND on the dark canvas.
             That is arithmetically impossible: passing 4.5:1 on paper needs
             luminance <= 0.167, passing on the dark surface needs >= 0.209.
             So it flips per theme — #6e6577 (5.18:1) light, #a89dba (~6.9:1)
             dark. Deliberately NOT applied to the other steps: authors pick
             e.g. `dark:text-gray-300` meaning "light grey in dark mode", and
             flipping that step would invert their intent and hide the text. */
          500: "rgb(var(--gray-500) / <alpha-value>)",
          600: "#5b5266",
          700: "#423a4d",
          800: "#2b2440",
          900: "#1a1428",
          950: "#0e0b16",
        },
        dld: {
          violet: "rgb(var(--dld-violet) / <alpha-value>)",
          amber: "rgb(var(--dld-amber) / <alpha-value>)",
          darkGrey: "rgb(var(--dld-dark-grey) / <alpha-value>)",
          grey: "rgb(var(--dld-grey) / <alpha-value>)",
          black: "rgb(var(--dld-black) / <alpha-value>)",
          white: "rgb(var(--dld-white) / <alpha-value>)",
          white80: "rgb(var(--dld-white) / 0.8)",
          /* Gold as TEXT on a light surface. Theme-aware (see global.css):
             antique #B8873A in light, the brand fill gold in dark. Use this
             for gold COPY; gold1/gold2 stay the gradient stops and fills. */
          goldInk: "rgb(var(--dld-gold-ink) / <alpha-value>)",
          gold1: "rgb(var(--dld-gold-1) / <alpha-value>)",
          gold2: "rgb(var(--dld-gold-2) / <alpha-value>)",
          gold3: "rgb(var(--dld-gold-3) / <alpha-value>)",
          gold4: "rgb(var(--dld-gold-4) / <alpha-value>)",
          gold5: "rgb(var(--dld-gold-5) / <alpha-value>)",
          gold6: "rgb(var(--dld-gold-6) / <alpha-value>)",
          violetDark: "rgb(var(--dld-violet-dark) / <alpha-value>)",
          violetMid: "rgb(var(--dld-violet-mid) / <alpha-value>)",
          violetLight: "rgb(var(--dld-violet-light) / <alpha-value>)",
          // Editorial surface tokens (theme-aware via CSS vars)
          surface: "rgb(var(--dld-surface) / <alpha-value>)",
          surfaceDeep: "rgb(var(--dld-surface-deep) / <alpha-value>)",
          text: "rgb(var(--dld-text) / <alpha-value>)",
          textSoft: "rgb(var(--dld-text-soft) / <alpha-value>)",
          textMute: "rgb(var(--dld-text-mute) / <alpha-value>)",
          rule: "rgb(var(--dld-rule) / <alpha-value>)",
          ruleStrong: "rgb(var(--dld-rule-strong) / <alpha-value>)",
          // Editorial display surfaces (constant across themes)
          deepPurple: "rgb(var(--dld-deep-purple) / <alpha-value>)",
          royalPurple: "rgb(var(--dld-royal-purple) / <alpha-value>)",
          // Button surfaces (theme-aware, see global.css): the home page's
          // secondary fill + ink, and the hairline the ghost variant draws.
          btn2: "rgb(var(--dld-btn2) / <alpha-value>)",
          btn2Hover: "rgb(var(--dld-btn2-hover) / <alpha-value>)",
          ink: "rgb(var(--dld-ink) / <alpha-value>)",
          hairline: "rgb(var(--dld-hairline) / <alpha-value>)",
        },
        gradient: {
          violet: {
            from: "rgb(var(--dld-violet-grad-from) / <alpha-value>)",
            mid: "rgb(var(--dld-violet-grad-mid) / <alpha-value>)",
            to: "rgb(var(--dld-violet-grad-to) / <alpha-value>)",
          },
          gold: {
            from: "rgb(var(--dld-gold-grad-from) / <alpha-value>)",
            mid: "rgb(var(--dld-gold-grad-mid) / <alpha-value>)",
            to: "rgb(var(--dld-gold-grad-to) / <alpha-value>)",
          },
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        // A board row a vote just landed on (hooks/useJustVoted.ts). Only a `from`: each glow fades back to the row's
        // own background and shadow, so a white card or a tinted "New" row never snaps at the end.
        "vote-glow": {
          from: {
            backgroundColor: "rgba(130, 107, 255, 0.16)",
            boxShadow: "0 0 0 2px rgba(130, 107, 255, 0.45), 0 0 24px rgba(130, 107, 255, 0.35)",
          },
        },
        "vote-pop": {
          "20%": { transform: "scale(1.3)", textShadow: "0 0 12px rgba(130, 107, 255, 0.85)" },
        },
        "accordion-down": {
          from: { height: 0 },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: 0 },
        },
        "slow-spin": {
          from: { transform: "rotate(0deg)" },
          to: { transform: "rotate(360deg)" },
        },
        "scroll": {
          "0%": { transform: "translateX(0%)" },
          "100%": { transform: "translateX(-50%)" },
        },
        // Vertical twin of `scroll`, for a duplicated track that loops by exactly one set.
        // Durationless like its sibling: the caller sets `animationDuration` from the row
        // count so the speed stays px/s rather than list-length-dependent.
        "scroll-y": {
          "0%": { transform: "translateY(0)" },
          "100%": { transform: "translateY(-50%)" },
        },
        "spin-slow": {
          "0%": { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        "pulse-slow": {
          "0%, 100%": { opacity: 0.6 },
          "50%": { opacity: 0.8 },
        },
        "gleam": {
          "0%": { backgroundPosition: "100% 0" },
          "100%": { backgroundPosition: "-100% 0" },
        },
        "slideIn": {
          "0%": {
            opacity: 0,
            transform: "translateX(20px)"
          },
          "100%": {
            opacity: 1,
            transform: "translateX(0)"
          },
        },
        "shimmer": {
          "0%": {
            transform: "translateX(-100%)"
          },
          "100%": {
            transform: "translateX(100%)"
          },
        },
        "swingLeftRight": {
          "0%, 100%": {
            transform: "translateX(-8px) rotate(-3deg)"
          },
          "50%": {
            transform: "translateX(8px) rotate(3deg)"
          },
        },
        "bubble-pulse": {
          "0%, 100%": {
            transform: "scale(0.3)",
            opacity: "0.6",
          },
          "50%": {
            transform: "scale(1)",
            opacity: "0.3",
          },
        },
        "sticky-slide-in": {
          "0%": {
            opacity: "0",
            transform: "translateY(-8px)",
          },
          "100%": {
            opacity: "1",
            transform: "translateY(0)",
          },
        },
      },
      animation: {
        "vote-glow": "vote-glow 2.8s ease-out",
        "vote-pop": "vote-pop 1.2s ease-out",
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "slow-spin": "slow-spin 20s linear infinite",
        "spin-slow": "spin-slow 15s linear infinite",
        "pulse-slow": "pulse-slow 4s ease-in-out infinite",
        "slideIn": "slideIn 0.5s ease-out forwards",
        "shimmer": "shimmer 0.5s ease-in-out forwards",
        "scroll": "scroll linear infinite",
        "scroll-y": "scroll-y linear infinite",
        "swing": "swingLeftRight 2s ease-in-out infinite",
        "bubble-pulse": "bubble-pulse 4s ease-in-out infinite",
        "sticky-slide-in": "sticky-slide-in 0.25s ease-out forwards",
        "gleam": "gleam 2s ease-in-out infinite",
      },
      fontFamily: {
        'playfair': ["var(--font-playfair, 'Playfair Display')", 'serif'],
        // Every face is next/font now, in BOTH trees (lib/fonts). The literal
        // family in the fallback slot is documentation of intent — nothing
        // declares those families any more. It must stay INSIDE var(): a bare
        // `var(--x), 'Author'` with --x undefined is invalid at computed-value
        // time, so the font would inherit rather than fall through.
        'author': ["var(--font-author, 'Author')", 'sans-serif'],
        'dm-sans': ["var(--font-dm-sans, 'DM Sans')", 'sans-serif'],
      },
      /**
       * DELPHI REPAINT (d11) — @tailwindcss/typography BAKES stock Tailwind
       * hexes into its own `--tw-prose-*` variables and does NOT read the
       * remapped `theme.colors.gray`. Left alone, every `<strong>` inside
       * prose renders stock cool #111827 mid-sentence while the surrounding
       * body copy is warm — a visible temperature shift inside one paragraph.
       * Re-point the plugin's palette at the same delphi values the rest of
       * the app uses. `invert` is the plugin's dark variant (`prose-invert`).
       */
      typography: {
        DEFAULT: {
          css: {
            "--tw-prose-body": "#423a4d",
            "--tw-prose-headings": "#1a1428",
            "--tw-prose-lead": "#5b5266",
            "--tw-prose-links": "#5b41d6",
            "--tw-prose-bold": "#1a1428",
            "--tw-prose-counters": "#6e6577",
            "--tw-prose-bullets": "#d3c9bd",
            "--tw-prose-hr": "#e7ded2",
            "--tw-prose-quotes": "#1a1428",
            "--tw-prose-quote-borders": "#e7ded2",
            "--tw-prose-captions": "#6e6577",
            "--tw-prose-code": "#1a1428",
            "--tw-prose-pre-code": "#e7ded2",
            "--tw-prose-pre-bg": "#1a1428",
            "--tw-prose-th-borders": "#d3c9bd",
            "--tw-prose-td-borders": "#e7ded2",
          },
        },
        invert: {
          css: {
            "--tw-prose-body": "#b5abc6",
            "--tw-prose-headings": "#f1ecf7",
            "--tw-prose-lead": "#a89dba",
            "--tw-prose-links": "#a594ff",
            "--tw-prose-bold": "#f1ecf7",
            "--tw-prose-counters": "#a89dba",
            "--tw-prose-bullets": "#3a3152",
            "--tw-prose-hr": "#251d3a",
            "--tw-prose-quotes": "#f1ecf7",
            "--tw-prose-quote-borders": "#251d3a",
            "--tw-prose-captions": "#a89dba",
            "--tw-prose-code": "#f1ecf7",
            "--tw-prose-pre-code": "#b5abc6",
            "--tw-prose-pre-bg": "#0e0b16",
            "--tw-prose-th-borders": "#3a3152",
            "--tw-prose-td-borders": "#251d3a",
          },
        },
      },
    },
  },
  plugins: [
    require('@tailwindcss/container-queries'),
    function({ addUtilities, theme, matchUtilities }) {
      const typographyUtilities = {};
      const responsiveUtilities = {};
      const lgBreakpoint = theme('screens.lg', '1024px');
      
      // Create utility classes for each typography variant
      Object.entries(TYPOGRAPHY_TOKENS).forEach(([variant, token]) => {
        const classes = token.className.split(' ');
        const baseUtility = {};
        const lgUtility = {};
        
        classes.forEach(cls => {
          const isLg = cls.startsWith('lg:');
          const cleanCls = isLg ? cls.replace('lg:', '') : cls;
          
          // Parse font-size
          if (cleanCls.startsWith('text-[')) {
            const match = cleanCls.match(/text-\[(\d+)px\]/);
            if (match) {
              if (isLg) {
                lgUtility.fontSize = `${match[1]}px`;
              } else {
                baseUtility.fontSize = `${match[1]}px`;
              }
            }
          }
          
          // Parse line-height
          if (cleanCls.startsWith('leading-[')) {
            const match = cleanCls.match(/leading-\[(\d+)px\]/);
            if (match) {
              if (isLg) {
                lgUtility.lineHeight = `${match[1]}px`;
              } else {
                baseUtility.lineHeight = `${match[1]}px`;
              }
            }
          }
          
          // Parse font-weight (only apply to base, not responsive)
          if (!isLg) {
            if (cleanCls === 'font-medium') baseUtility.fontWeight = '500';
            if (cleanCls === 'font-normal') baseUtility.fontWeight = '400';
            
            // Parse font-family - convert array to string
            if (cleanCls === 'font-author') {
              const fontFamily = theme('fontFamily.author');
              baseUtility.fontFamily = Array.isArray(fontFamily) ? fontFamily.join(', ') : fontFamily;
            }
            if (cleanCls === 'font-dm-sans') {
              const fontFamily = theme('fontFamily.dm-sans');
              baseUtility.fontFamily = Array.isArray(fontFamily) ? fontFamily.join(', ') : fontFamily;
            }
          }
        });
        
        // Add base utility (using type- prefix to avoid conflict with text- color utilities)
        typographyUtilities[`.type-${variant}`] = baseUtility;
        
        // Store responsive utility separately
        if (Object.keys(lgUtility).length > 0) {
          responsiveUtilities[`.type-${variant}`] = lgUtility;
        }
      });
      
      // Add base utilities
      addUtilities(typographyUtilities);
      
      // Add responsive utilities using media query wrapper
      if (Object.keys(responsiveUtilities).length > 0) {
        addUtilities({
          [`@media (min-width: ${lgBreakpoint})`]: responsiveUtilities,
        });
      }
    },
    require("@tailwindcss/typography"),
  ],
}