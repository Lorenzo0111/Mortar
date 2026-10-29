import { Arch, Box, Cone, Cylinder, Door, Floor, Lighting, Roof, Theme, themes, Walls } from "@mortar-build/core";

/** A stone chapel: a steep gable nave with arched windows cut into thick walls, and a bell tower with a spire. */
export default function Chapel() {
  return (
    <Theme value={themes.medieval}>
      <Floor size={[9, 17]} />
      <Walls at={[0, 1, 0]} size={[9, 17]} height={6} corners="stone_bricks">
        <Door side="front" width={2} material="dark_oak" />
      </Walls>
      {[3, 7, 11].map((z) => (
        <>
          <Arch at={[0, 2, z]} width={2} height={4} axis="z" material="chiseled_stone_bricks" thickness={0} />
          <Arch at={[8, 2, z]} width={2} height={4} axis="z" material="chiseled_stone_bricks" thickness={0} />
          <Box from={[0, 2, z]} to={[0, 5, z + 1]} material="glass_pane" />
          <Box from={[8, 2, z]} to={[8, 5, z + 1]} material="glass_pane" />
        </>
      ))}
      <Roof at={[0, 7, 0]} size={[9, 17]} type="gable" pitch={2} material="deepslate_tile" />
      <Lighting from={[2, 6, 2]} to={[6, 6, 14]} spacing={4} hanging />
      <Cylinder at={[4, 0, 21]} radius={3} height={14} material="stone_bricks" hollow />
      <Box from={[4, 1, 18]} to={[4, 2, 18]} material="air" />
      <Box from={[1, 10, 21]} to={[7, 11, 21]} material="air" />
      <Cone at={[4, 14, 21]} radius={3.5} height={8} material="deepslate_tiles" />
    </Theme>
  );
}
