import { Cone, Cylinder, Door, Fence, Floor, Group, Path, Roof, Theme, themes, Walls, Window } from "@mortar-build/core";

function HipHouse() {
  return (
    <Theme value={themes.nordic}>
      <Floor size={[9, 9]} />
      <Walls at={[0, 1, 0]} size={[9, 9]} height={4}>
        <Door side="front" width={2} />
        <Window side="left" width={2} />
        <Window side="right" width={2} />
      </Walls>
      <Roof at={[0, 5, 0]} size={[9, 9]} type="hip" material="spruce" />
    </Theme>
  );
}

function Tower() {
  return (
    <Group at={[16, 0, 2]}>
      <Cylinder at={[3, 0, 3]} radius={3} height={10} material="stone_bricks" hollow />
      <Cone at={[3, 10, 3]} radius={4} height={6} material="dark_oak_planks" />
    </Group>
  );
}

export default function Showcase() {
  return (
    <>
      <HipHouse />
      <Tower />
      <Fence from={[-3, 1, -3]} to={[11, 1, 13]} material="oak" gate="front" />
      <Path points={[[4, 13], [4, 18]]} width={3} y={0} />
    </>
  );
}
