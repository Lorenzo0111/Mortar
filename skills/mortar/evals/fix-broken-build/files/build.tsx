import { Cylinder, Door, Floor, Ladder, Repeat, Roof, Walls, Window } from "@mortar-build/core";

/** A keeper's cottage next to a striped tower. */
export default function Keeper() {
  return (
    <>
      <Floor size={[9, 7]} material="cobble_stone" />
      <Walls at={[0, 1, 0]} size={[9, 7]} height={4} material="oak_plank">
        <Door side="front" />
        <Window side="left" count={2} />
      </Walls>
      <Roof at={[0, 7, 0]} size={[9, 7]} type="gabel" material="spruce" />
      <Repeat count={4} step={[0, 3, 0]}>
        {(i) => <Cylinder at={[16, 1 + i * 3, 3]} radius={3} height={3} material={i % 2 ? "red_concrete" : "white_concrete"} hollow />}
      </Repeat>
      <Ladder at={[16, 1, 3]} height={12} facing="south" />
    </>
  );
}
