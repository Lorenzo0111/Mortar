import { Door, Floor, Group, Lighting, Pillar, Roof, Theme, Walls, Window } from "@mortar-build/core";

/** A three-tier pagoda: each storey is smaller than the one below, with its own wide hip roof. */
export default function Pagoda() {
  const tiers = [11, 9, 7];
  let y = 1;
  return (
    <Theme value={{ wall: "red_terracotta", trim: "dark_oak_log", roof: "deepslate_tile", floor: "dark_oak_planks", glass: "white_stained_glass_pane", wood: "dark_oak", light: "lantern" }}>
      <Floor size={[11, 11]} material="polished_deepslate" />
      {tiers.map((size, i) => {
        const at = (11 - size) / 2;
        const base = y;
        y += 5;
        return (
          <Group at={[at, base, at]}>
            <Walls size={[size, size]} height={3}>
              {i === 0 && <Door side="front" />}
              <Window side="left" />
              <Window side="right" />
              {i > 0 && <Window side="front" />}
              <Window side="back" />
            </Walls>
            <Floor at={[0, 3, 0]} size={[size, size]} />
            <Roof at={[0, 4, 0]} size={[size, size]} type="hip" overhang={2} />
            <Lighting from={[1, 2, 1]} to={[size - 2, 2, size - 2]} spacing={4} hanging />
          </Group>
        );
      })}
      <Pillar at={[5, y - 1, 5]} height={3} material="gold_block" capital="lightning_rod" />
    </Theme>
  );
}
