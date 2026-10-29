import { Cylinder, Dome, Door, Floor, Lighting, Staircase, Theme, themes, Walls, Window } from "@mortar-build/core";

/** An observatory: a square stone hall with a round drum and a glass dome on top, reached by an outside staircase. */
export default function Observatory() {
  return (
    <Theme value={themes.medieval}>
      <Floor size={[13, 13]} />
      <Walls at={[0, 1, 0]} size={[13, 13]} height={5} frame>
        <Door side="front" width={2} />
        <Window side="left" count={2} height={3} />
        <Window side="right" count={2} height={3} />
        <Window side="back" count={3} height={3} />
      </Walls>
      <Floor at={[0, 6, 0]} size={[13, 13]} material="polished_andesite" border="stone_bricks" />
      <Cylinder at={[6, 7, 6]} radius={5} height={2} material="stone_bricks" hollow />
      <Dome center={[6, 9, 6]} radius={5} material="light_blue_stained_glass" hollow />
      <Staircase at={[13, 1, 3]} direction="back" steps={5} material="stone_brick" solid />
      <Lighting from={[2, 5, 2]} to={[10, 5, 10]} spacing={4} hanging />
    </Theme>
  );
}
