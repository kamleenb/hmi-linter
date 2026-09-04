import { Box, styled } from '@mui/material';
import { theme } from './mock-theme';

export function BadCard() {
  return (
    <Box sx={{ color: '#ff0000', backgroundColor: 'rgb(255,255,255)', padding: '13px', fontSize: '15px' }}>
      <svg width="24" height="24" viewBox="0 0 24 24">
        <path fill="#3366ff" d="M0 0h24v24H0z" />
      </svg>
      Hello
    </Box>
  );
}

const StyledDiv = styled('div')({
  color: '#00ff00',
  margin: '7px',
});

export function GoodCard() {
  return (
    <Box sx={{ color: theme.palette.text.primary, backgroundColor: theme.palette.background.paper, p: 2, fontSize: theme.typography.body1.fontSize }}>
      <svg width="24" height="24" viewBox="0 0 24 24">
        <path fill="currentColor" d="M0 0h24v24H0z" />
      </svg>
      Hello
    </Box>
  );
}
