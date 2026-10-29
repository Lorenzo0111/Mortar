import { Box, Fence, Fill, Lighting, Pillar, Repeat, Staircase, Theme, themes } from "@mortar-build/core";

/** A harbour pier over water: a plank deck on log piles, fences along the edges, lanterns and a ladder of stairs down to the water. */
export default function Pier() {
  return (
    <Theme value={themes.nordic}>
      <Fill from={[-4, 0, -2]} to={[10, 2, 26]} material="water" replace="all" />
      <Repeat count={7} step={[0, 0, 4]}>
        <Pillar at={[0, 0, 0]} height={4} material="spruce_log" />
        <Pillar at={[6, 0, 0]} height={4} material="spruce_log" />
      </Repeat>
      <Box from={[0, 4, 0]} to={[6, 4, 24]} material="spruce_planks" />
      <Box from={[-3, 4, 20]} to={[0, 4, 24]} material="spruce_planks" />
      <Fence from={[0, 5, 0]} to={[6, 5, 24]} material="spruce" gate="back" />
      <Lighting from={[0, 6, 0]} to={[6, 6, 24]} spacing={6} material="lantern" />
      <Staircase at={[-3, 1, 19]} direction="front" steps={3} material="spruce" solid />
    </Theme>
  );
}
