import { Block, Cylinder, Dome, gradient, Group, Ladder, Pillar, Repeat } from "@mortar-build/core";

/** A striped lighthouse: a tapering tower, a glass lantern room and a copper dome, using gradient() and Repeat. */
export default function Lighthouse() {
  const stripes = (y: number) => (Math.floor(y / 3) % 2 === 0 ? "white_concrete" : "red_concrete");
  return (
    <Group>
      <Cylinder at={[6, 0, 6]} radius={6} height={2} material={gradient({ axis: "y", to: 1, stops: ["stone_bricks", "polished_andesite"] })} />
      <Repeat count={6} step={[0, 3, 0]}>
        {(i) => <Cylinder at={[6, 2, 6]} radius={4.5 - i * 0.3} height={3} material={stripes(i * 3)} hollow />}
      </Repeat>
      <Pillar at={[6, 2, 6]} height={18} material="stone_bricks" />
      <Ladder at={[6, 2, 5]} height={18} facing="north" />
      <Cylinder at={[6, 20, 6]} radius={4} height={1} material="polished_andesite" />
      <Cylinder at={[6, 21, 6]} radius={3} height={3} material="glass" hollow />
      <Block at={[6, 21, 6]} id="sea_lantern" />
      <Block at={[6, 22, 6]} id="sea_lantern" />
      <Dome center={[6, 24, 6]} radius={3} material="waxed_oxidized_copper" />
    </Group>
  );
}
