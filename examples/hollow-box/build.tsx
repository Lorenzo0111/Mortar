import { Box, Walls, Door, Floor } from "@mortar-build/core";

/** The smallest useful build: a hollow stone box with a correctly facing oak door in the front (south) wall. */
export default function HollowBox() {
  return (
    <>
      <Floor size={[7, 7]} material="cobblestone" />
      <Walls at={[0, 1, 0]} size={[7, 7]} height={4} material="stone_bricks" corners={false}>
        <Door side="front" material="oak" />
      </Walls>
      <Box from={[0, 5, 0]} to={[6, 5, 6]} material="stone_brick_slab" />
    </>
  );
}
