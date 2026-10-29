import { Block, Box, Floor, Path, pattern, Polygon, Repeat, Theme, themes } from "@mortar-build/core";
import { Well } from "@mortar-build/kit-medieval";

const flowers = pattern({ poppy: 2, dandelion: 2, cornflower: 2, oxeye_daisy: 2, allium: 1, azure_bluet: 1, short_grass: 6 });

/** A walled flower garden: grass beds with mixed flowers, gravel paths, hedges and a well in the middle. */
export default function Garden() {
  return (
    <Theme value={themes.plain}>
      <Floor size={[21, 21]} material="grass_block" />
      <Box from={[1, 1, 1]} to={[19, 1, 19]} material={flowers} />
      <Path points={[[10, 0], [10, 20]]} width={3} material="gravel" />
      <Path points={[[0, 10], [20, 10]]} width={3} material="gravel" />
      <Box from={[9, 1, 0]} to={[11, 1, 20]} material="air" />
      <Box from={[0, 1, 9]} to={[20, 1, 11]} material="air" />
      <Polygon points={[[6, 6], [14, 6], [14, 14], [6, 14]]} y={0} material="stone_bricks" />
      <Box from={[6, 1, 6]} to={[14, 1, 14]} material="air" />
      <Well at={[8, 1, 8]} />
      <Box from={[0, 1, 0]} to={[20, 2, 20]} material="oak_leaves[persistent=true]" walls />
      <Box from={[9, 1, 0]} to={[11, 2, 0]} material="air" />
      <Box from={[9, 1, 20]} to={[11, 2, 20]} material="air" />
      <Box from={[0, 1, 9]} to={[0, 2, 11]} material="air" />
      <Box from={[20, 1, 9]} to={[20, 2, 11]} material="air" />
      <Repeat count={4} step={[0, 0, 0]}>
        {(i) => <Block at={[i % 2 ? 2 : 18, 1, i < 2 ? 2 : 18]} id="flowering_azalea" />}
      </Repeat>
    </Theme>
  );
}
