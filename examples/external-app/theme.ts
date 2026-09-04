import { createTheme } from '@mui/material/styles';

/**
 * This app's own MUI theme -- deliberately different from hmi-linter's
 * examples/mock-theme.ts, to make it obvious tokens:extract/contrast below
 * are reading *this* theme, not the one shipped inside the package.
 */
export const theme = createTheme({
  palette: {
    primary: { main: '#0d6efd', contrastText: '#ffffff' },
    secondary: { main: '#6610f2', contrastText: '#ffffff' },
    error: { main: '#dc3545', contrastText: '#ffffff' },
    text: { primary: '#212529', secondary: '#6c757d' },
    background: { default: '#f8f9fa', paper: '#ffffff' },
  },
  typography: {
    fontFamily: '"Inter", "Helvetica", "Arial", sans-serif',
    h1: { fontSize: '2.25rem' },
    body1: { fontSize: '1rem' },
    body2: { fontSize: '0.875rem' },
  },
  spacing: 8,
  breakpoints: {
    values: { xs: 0, sm: 576, md: 768, lg: 992, xl: 1200 },
  },
});
