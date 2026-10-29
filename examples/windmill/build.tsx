import { Block, Cone, Cylinder, Group, Line, Theme, themes } from "@mortar-build/core";

/** A windmill: a tapering stone tower, a conical roof and four sails built from lines of planks and fences. */
export default function Windmill() {
  const hub: [number, number, number] = [5, 13, 11];
  const sails = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ] as const;
  return (
    <Theme value={themes.medieval}>
      <Cylinder at={[5, 0, 5]} radius={4.5} height={4} hollow />
      <Cylinder at={[5, 4, 5]} radius={4} height={4} hollow />
      <Cylinder at={[5, 8, 5]} radius={3.5} height={4} hollow />
      <Cone at={[5, 12, 5]} radius={4.5} height={6} material="dark_oak_planks" />
      <Block at={[5, 13, 10]} id="dark_oak_log[axis=z]" />
      <Block at={hub} id="dark_oak_log[axis=z]" />
      <Group>
        {sails.map(([dx, dy]) => (
          <>
            <Line from={hub} to={[hub[0] + dx * 7, hub[1] + dy * 7, hub[2]]} material="dark_oak_fence" />
            <Line from={[hub[0] + dx * 2 + dy, hub[1] + dy * 2 - dx, hub[2]]} to={[hub[0] + dx * 7 + dy, hub[1] + dy * 7 - dx, hub[2]]} material="white_wool" />
          </>
        ))}
      </Group>
      <Block at={[5, 0, 9]} id="spruce_door[facing=north,half=lower]" />
      <Block at={[5, 1, 9]} id="spruce_door[facing=north,half=upper]" />
    </Theme>
  );
}
