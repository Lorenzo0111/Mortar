import { Door, Floor, Lighting, Roof, Theme, themes, Walls, Window, pattern } from "@mortar-build/core";

/** A small cottage: stone base, timber walls, gable roof. */
export default function Cottage() {
  return (
    <Theme value={themes.medieval}>
      <Floor size={[9, 7]} material={pattern({ cobblestone: 3, mossy_cobblestone: 1 })} />
      <Walls at={[0, 1, 0]} size={[9, 7]} height={4} material="spruce_planks" frame>
        <Door side="front" />
        <Window side="front" count={2} shutters />
        <Window side="left" />
        <Window side="right" />
        <Window side="back" count={2} />
      </Walls>
      <Roof at={[0, 5, 0]} size={[9, 7]} type="gable" material="dark_oak" fill="spruce_planks" />
      <Lighting from={[2, 4, 2]} to={[6, 4, 4]} spacing={4} hanging />
    </Theme>
  );
}
