import { Door, Fence, Floor, Lighting, Path, Roof, Theme, themes, Walls, Window } from "@mortar-build/core";

/** A long Nordic hall: low spruce walls on a stone base, a steep spruce roof and a fenced yard. */
export default function NordicLonghouse() {
  return (
    <Theme value={themes.nordic}>
      <Floor size={[19, 9]} material={themes.nordic.foundation} />
      <Walls at={[0, 1, 0]} size={[19, 9]} height={3} frame>
        <Door side="front" width={2} />
        <Window side="front" count={4} />
        <Window side="back" count={4} />
        <Door side="left" />
      </Walls>
      <Roof at={[0, 4, 0]} size={[19, 9]} type="gable" pitch={2} fill="spruce_planks" />
      <Lighting from={[2, 3, 2]} to={[16, 3, 6]} spacing={4} hanging />
      <Fence from={[-3, 0, -3]} to={[21, 0, 13]} material="spruce" gate="front" />
      <Path points={[[9, 9], [9, 12]]} width={2} />
    </Theme>
  );
}
