import { Box, Door, Floor, Lighting, Pillar, Roof, Theme, themes, Walls, Window } from "@mortar-build/core";

/** A modern two-level villa: white concrete, wide glass, flat roofs and an open terrace on the cantilevered upper floor. */
export default function ModernHouse() {
  return (
    <Theme value={themes.modern}>
      <Floor size={[15, 9]} material="polished_andesite" />
      <Walls at={[0, 1, 0]} size={[15, 9]} height={4} corners="light_gray_concrete">
        <Door side="front" width={2} material="birch" />
        <Window side="front" count={2} width={4} height={3} />
        <Window side="back" count={3} width={3} />
        <Window side="left" width={5} />
        <Window side="right" width={5} />
      </Walls>
      <Roof at={[0, 5, 0]} size={[15, 9]} type="flat" overhang={1} material="polished_andesite" />
      <Walls at={[4, 6, 0]} size={[11, 7]} height={3} corners={false}>
        <Window side="front" count={2} width={3} />
        <Window side="right" width={3} />
        <Window side="left" width={3} />
      </Walls>
      <Roof at={[4, 9, 0]} size={[11, 7]} type="flat" overhang={1} material="polished_andesite" />
      <Box from={[0, 6, 7]} to={[3, 6, 8]} material="smooth_quartz_slab" />
      <Pillar at={[0, 6, 8]} height={1} material="glass_pane" />
      <Lighting from={[2, 4, 2]} to={[12, 4, 6]} spacing={5} />
    </Theme>
  );
}
