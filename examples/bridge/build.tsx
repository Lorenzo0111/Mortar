import { Arch, Box, Fence, Lighting, Mirror, pattern, Repeat, Group } from "@mortar-build/core";

const stone = pattern({ stone_bricks: 5, mossy_stone_bricks: 2, cracked_stone_bricks: 1 });

/** Half of a stone arch bridge: a solid body with two arches cut through it. */
function Half() {
  return (
    <Group>
      <Box from={[0, 0, 0]} to={[11, 4, 4]} material={stone} />
      <Repeat count={2} step={[6, 0, 0]}>
        <Arch at={[1, 0, 0]} width={4} height={4} thickness={1} depth={5} material={stone} />
      </Repeat>
      <Box from={[0, 5, 0]} to={[11, 5, 4]} material="stone_brick_slab[type=top]" />
    </Group>
  );
}

/** A stone arch bridge, mirrored for symmetry, with a fenced deck and lanterns. */
export default function Bridge() {
  return (
    <Group>
      <Half />
      <Group at={[12, 0, 0]}>
        <Mirror axis="x"><Half /></Mirror>
      </Group>
      <Fence from={[0, 6, 0]} to={[23, 6, 4]} material="stone_brick" />
      <Lighting from={[0, 7, 0]} to={[23, 7, 0]} spacing={6} material="lantern" />
      <Lighting from={[0, 7, 4]} to={[23, 7, 4]} spacing={6} material="lantern" />
    </Group>
  );
}
