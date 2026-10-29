import { Box, Cone, Extrude, gradient, Polygon, Stack } from "@mortar-build/core";

/** An obelisk on a stepped octagonal plinth, built with <Polygon>, <Extrude>, <Stack> and a <Cone> tip. */
export default function Obelisk() {
  const octagon = (r: number, c: number) =>
    [[c - r / 2, c - r], [c + r / 2, c - r], [c + r, c - r / 2], [c + r, c + r / 2], [c + r / 2, c + r], [c - r / 2, c + r], [c - r, c + r / 2], [c - r, c - r / 2]] as const;
  return (
    <Stack>
      <Polygon points={octagon(8, 8)} material="polished_andesite" />
      <Polygon points={octagon(6, 8).map(([x, z]) => [x, z] as const)} material="stone_bricks" />
      <Extrude points={octagon(4, 8)} height={2} material="chiseled_stone_bricks" />
      <Box from={[6, 0, 6]} to={[10, 13, 10]} material={gradient({ axis: "y", to: 13, stops: ["polished_granite", "smooth_quartz"] })} />
      <Cone at={[8, 0, 8]} radius={2.6} height={4} material="gold_block" />
    </Stack>
  );
}
