import { Block, Box, Floor, Grid, Group, pattern, Pillar, Repeat, Theme, themes } from "@mortar-build/core";

const AWNINGS = ["red", "yellow", "blue", "lime", "orange", "cyan"] as const;

/** One market stall: a counter, four posts and a striped wool awning in the stall's colour. */
function Stall(props: { color: (typeof AWNINGS)[number] }) {
  return (
    <>
      <Box from={[0, 0, 0]} to={[4, 0, 0]} material="spruce_planks" />
      <Block at={[1, 1, 0]} id="barrel[facing=up]" />
      <Block at={[3, 1, 0]} id="hay_block" />
      {[[0, 0], [4, 0], [0, 3], [4, 3]].map(([x, z]) => <Pillar at={[x!, 0, z!]} height={3} material="spruce_fence" />)}
      <Repeat count={5} step={[1, 0, 0]}>
        {(i) => <Box from={[0, 3, -1]} to={[0, 3, 3]} material={i % 2 ? "white_wool" : `${props.color}_wool`} />}
      </Repeat>
    </>
  );
}

/** A market square: a cobbled plaza with a grid of colourful stalls. */
export default function Market() {
  return (
    <Theme value={themes.medieval}>
      <Floor size={[25, 19]} material={pattern({ cobblestone: 4, stone_bricks: 3, mossy_cobblestone: 1, andesite: 1 })} />
      <Group at={[2, 1, 2]}>
        <Grid cols={3} gap={[3, 4]}>
          {AWNINGS.map((color) => (
            <Stall color={color} />
          ))}
        </Grid>
      </Group>
    </Theme>
  );
}
