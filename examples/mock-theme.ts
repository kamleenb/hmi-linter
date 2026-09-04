import { createTheme } from '@mui/material/styles';

/**
 * Stand-in for the theme npm package that hasn't arrived yet. Shaped like a
 * typical MUI theme so the rest of the pipeline (extraction, diff, contrast
 * checks) can be exercised end-to-end. Swap `hmi-lint.config.ts`'s
 * `theme.module` to point at the real package once you have it — nothing
 * else needs to change as long as it also exports an MUI theme object.
 */
export const theme = createTheme({
  palette: {
    primary: { main: '#1565c0', contrastText: '#ffffff' },
    secondary: { main: '#7b1fa2', contrastText: '#ffffff' },
    error: { main: '#c62828', contrastText: '#ffffff' },
    warning: { main: '#ef6c00', contrastText: '#000000' },
    text: { primary: '#1a1a1a', secondary: '#5f5f5f' },
    background: { default: '#fafafa', paper: '#ffffff' },
  },
  typography: {
    fontFamily: '"Roboto", "Helvetica", "Arial", sans-serif',
    h1: { fontSize: '2.5rem' },
    h2: { fontSize: '2rem' },
    body1: { fontSize: '1rem' },
    body2: { fontSize: '0.875rem' },
    caption: { fontSize: '0.75rem' },
  },
  spacing: 8,
  breakpoints: {
    values: { xs: 0, sm: 600, md: 900, lg: 1200, xl: 1536 },
  },
});
