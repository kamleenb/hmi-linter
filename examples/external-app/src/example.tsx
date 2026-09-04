// Pretend this is some other team's existing component, in their own app,
// which already depends on hmi-linter for design-token linting.
export function Banner() {
  return (
    <div style={{ color: '#ff0000', padding: '16px' }}>
      Hardcoded values here get flagged by hmi-linter's rules, on top of
      whatever this app's own Biome rules already check.
    </div>
  );
}
