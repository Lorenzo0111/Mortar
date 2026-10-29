import {
  Anchor, Arch, Block, Box, Cone, Cylinder, Door, Fill, Floor, Group, Ladder, Lighting, Pillar, Roof, Theme, themes,
  useTheme, Walls, Window, type Material, type MortarNode, type ThemeValue, type Vec2, type Vec3,
} from "@mortar-build/core";

export interface HouseProps {
  /** Minimum corner. Default [0, 0, 0]. */
  at?: Vec3;
  /** Footprint [width, depth], walls included. Default [9, 7]. */
  size?: Vec2;
  /** Number of storeys. Default 1. */
  floors?: number;
  /** Wall height of each storey. Default 4. */
  storey?: number;
  roof?: "gable" | "hip";
  /** Theme for this house. Default: the enclosing theme, or the medieval one. */
  theme?: Partial<ThemeValue>;
  /** Wall material (overrides the theme's wall). */
  walls?: Material;
  chimney?: boolean;
  /** Bed, crafting table, furnace and chest on the ground floor. Default true. */
  furnished?: boolean;
}

/**
 * A timber-framed house with a stone foundation, windows on every side, a roof, a front door with a
 * step, interior lighting and (optionally) a chimney and furniture. Adds an "entrance" marker.
 * @example <House size={[11, 7]} floors={2} roof="gable" chimney />
 */
export function House(props: HouseProps): MortarNode {
  const [w, d] = props.size ?? [9, 7];
  const floors = Math.max(1, props.floors ?? 1);
  const h = props.storey ?? 4;
  const theme = { ...themes.medieval, ...props.theme };
  const roofY = floors * (h + 1);
  const doorX = Math.floor((w - 1) / 2);
  const peak = roofY + Math.floor((Math.min(w, d) + 1) / 2);
  const wallMaterial = props.walls ?? theme.wall;
  const windows = (len: number) => Math.max(1, Math.floor((len - 2) / 4));
  return (
    <Group at={props.at}>
      <Theme value={theme}>
        <Floor size={[w, d]} material={theme.foundation} />
        {Array.from({ length: floors }, (_, i) => {
          const y = 1 + i * (h + 1);
          return (
            <>
              {i > 0 && <Floor at={[0, y - 1, 0]} size={[w, d]} material={theme.floor} border={theme.trim} />}
              <Walls at={[0, y, 0]} size={[w, d]} height={h} material={wallMaterial} frame={i === 0}>
                {i === 0 && <Door side="front" />}
                <Window side="front" count={i === 0 ? 2 : windows(w)} shutters={i === 0} />
                <Window side="back" count={windows(w)} />
                <Window side="left" count={windows(d)} />
                <Window side="right" count={windows(d)} />
              </Walls>
              <Lighting from={[1, y + h - 1, 1]} to={[w - 2, y + h - 1, d - 2]} spacing={4} hanging />
            </>
          );
        })}
        <Roof at={[0, roofY, 0]} size={[w, d]} type={props.roof ?? "gable"} fill={wallMaterial} />
        {floors > 1 && <Ladder at={[w - 2, 1, 1]} height={roofY - 1} facing="south" />}
        {props.chimney && (
          <>
            <Pillar at={[1, 1, 1]} height={peak + 2} material="cobblestone" />
            <Block at={[1, peak + 2, 1]} id="campfire" states={{ lit: true, signal_fire: false }} />
          </>
        )}
        {(props.furnished ?? true) && w >= 7 && d >= 6 && (
          <>
            <Block at={[w - 2, 1, 1]} id="crafting_table" />
            <Block at={[w - 3, 1, 1]} id="furnace" states={{ facing: "south" }} />
            <Block at={[w - 2, 1, d - 3]} id="chest" states={{ facing: "west" }} />
            <Block at={[props.chimney ? 2 : 1, 1, d - 2]} id="red_bed" states={{ facing: "north", part: "foot" }} />
          </>
        )}
        <Block at={[doorX, 0, d]} id={{ family: theme.roof, part: "stairs" }} states={{ facing: "north" }} />
        <Anchor name="entrance" at={[doorX, 1, d]} />
      </Theme>
    </Group>
  );
}

export interface TowerProps {
  /** Minimum corner. Default [0, 0, 0]. */
  at?: Vec3;
  /** Radius of the tower body. Default 3. */
  radius?: number;
  /** Height of the body. Default 12. */
  height?: number;
  /** "cone" or "crenellated" (a flat top with battlements). Default "cone". */
  top?: "cone" | "crenellated";
  /** Blocks between internal floors. Default 5. */
  floorEvery?: number;
}

/**
 * A round tower with a door, arrow slits, internal floors and a cone or battlement top.
 * @example <Tower radius={4} height={16} top="crenellated" />
 */
export function Tower(props: TowerProps): MortarNode {
  const theme = useTheme();
  const r = props.radius ?? 3;
  const height = props.height ?? 12;
  const every = props.floorEvery ?? 5;
  const c: Vec3 = [r, 0, r];
  const floors = Array.from({ length: Math.floor((height - 1) / every) }, (_, i) => (i + 1) * every);
  return (
    <Group at={props.at}>
      <Cylinder at={c} radius={r} height={height} material={theme.wall} hollow />
      <Cylinder at={c} radius={r - 1} height={1} material={theme.floor} />
      {floors.map((y) => <Cylinder at={[r, y, r]} radius={r - 1} height={1} material={theme.floor} />)}
      {/* Arrow slits on the sides and above the door; the north wall carries the ladder. */}
      {[1, ...floors.map((y) => y + 1)].filter((y) => y + 2 < height).flatMap((y) => [
        <Block at={[0, y + 1, r]} id="air" />,
        <Block at={[2 * r, y + 1, r]} id="air" />,
        ...(y > 1 ? [<Block at={[r, y + 1, 2 * r]} id="air" />] : []),
      ])}
      <Block at={[r, 1, 2 * r]} id={{ family: theme.wood, part: "door" }} states={{ facing: "north", half: "lower" }} />
      <Block at={[r, 2, 2 * r]} id={{ family: theme.wood, part: "door" }} states={{ facing: "north", half: "upper" }} />
      <Ladder at={[r, 1, 1]} height={height - 1} facing="south" />
      {props.top === "crenellated" ? (
        <>
          <Cylinder at={[r, height, r]} radius={r + 1} height={1} material={theme.wall} />
          <Merlons center={[r, height + 1, r]} radius={r + 1} material={theme.wall} />
          <Block at={[r, height, 1]} id="air" />
        </>
      ) : (
        <Cone at={[r, height, r]} radius={r + 1.5} height={r + 4} material={{ family: theme.roof, part: "full" }} />
      )}
      <Lighting from={[r, 1 + 2, r]} to={[r, 1 + 2, r]} />
      <Anchor name="tower-door" at={[r, 1, 2 * r + 1]} />
    </Group>
  );
}

/** Alternating blocks around a circle, for battlements. */
function Merlons(props: { center: Vec3; radius: number; material: Material }): MortarNode {
  const [cx, cy, cz] = props.center;
  const ring: Vec2[] = [];
  const r = props.radius;
  for (let x = -r; x <= r; x++) {
    for (let z = -r; z <= r; z++) {
      const dd = x * x + z * z;
      const inside = (rad: number) => dd <= rad * rad + rad * 0.8;
      if (inside(r) && !inside(r - 1)) ring.push([x, z]);
    }
  }
  return ring
    .filter(([x, z]) => (Math.round(Math.atan2(z, x) / (Math.PI / (2 * r))) & 1) === 0)
    .map(([x, z]) => <Block at={[cx + x, cy, cz + z]} id={props.material} />);
}

export interface WellProps {
  at?: Vec3;
}

/**
 * A village well: stone rim, water, four posts and a small roof.
 * @example <Well at={[20, 0, 4]} />
 */
export function Well(props: WellProps): MortarNode {
  const theme = useTheme();
  return (
    <Group at={props.at}>
      <Box from={[0, 0, 0]} to={[4, 1, 4]} material={theme.foundation} walls floor />
      <Fill from={[1, 0, 1]} to={[3, 1, 3]} material="water" replace="all" />
      {([[0, 0], [4, 0], [0, 4], [4, 4]] as const).map(([x, z]) => (
        <Pillar at={[x, 2, z]} height={2} material={{ family: theme.wood, part: "fence" }} />
      ))}
      <Roof at={[0, 4, 0]} size={[5, 5]} type="pyramid" overhang={0} />
    </Group>
  );
}

export interface CastleWallProps {
  at?: Vec3;
  /** Length along `axis`. */
  length: number;
  /** Axis the wall runs along. Default "x". */
  axis?: "x" | "z";
  /** Default 7. */
  height?: number;
  /** Default 3. */
  thickness?: number;
  /** Battlements on both edges. Default true. */
  crenellations?: boolean;
  material?: Material;
}

/**
 * A thick castle wall with a walkway and battlements.
 * @example <CastleWall length={24} height={8} />
 */
export function CastleWall(props: CastleWallProps): MortarNode {
  const theme = useTheme();
  const material = props.material ?? theme.wall;
  const height = props.height ?? 7;
  const t = props.thickness ?? 3;
  const len = props.length;
  const size: Vec3 = props.axis === "z" ? [t, height, len] : [len, height, t];
  const merlons: MortarNode[] = [];
  if (props.crenellations ?? true) {
    for (let i = 0; i < len; i += 2) {
      for (const side of [0, t - 1]) {
        merlons.push(<Block at={props.axis === "z" ? [side, height, i] : [i, height, side]} id={material} />);
      }
    }
  }
  return (
    <Group at={props.at}>
      <Box at={[0, 0, 0]} size={size} material={material} />
      {merlons}
    </Group>
  );
}

export interface GateProps {
  at?: Vec3;
  /** Opening width. Default 3. */
  width?: number;
  /** Opening height. Default 5. */
  height?: number;
  /** Wall height. Default 8. */
  wallHeight?: number;
  /** Wall length on each side of the opening. Default 4. */
  wing?: number;
  /** Towers on both ends. Default true. */
  towers?: boolean;
}

/**
 * A gatehouse: a wall section with an arched opening, flanked by towers.
 * @example <Gate width={4} height={6} />
 */
export function Gate(props: GateProps): MortarNode {
  const width = props.width ?? 3;
  const height = props.height ?? 5;
  const wallHeight = props.wallHeight ?? 8;
  const wing = props.wing ?? 4;
  const length = width + 2 * wing;
  const r = 3;
  const towerOffset = props.towers ?? true ? 2 * r + 1 : 0;
  return (
    <Group at={props.at}>
      {props.towers !== false && <Tower at={[0, 0, -r + 1]} radius={r} height={wallHeight + 3} top="crenellated" />}
      <CastleWall at={[towerOffset, 0, 0]} length={length} height={wallHeight} />
      <Arch at={[towerOffset + wing, 0, 0]} width={width} height={height} depth={3} material="stone_bricks" />
      {props.towers !== false && <Tower at={[towerOffset + length, 0, -r + 1]} radius={r} height={wallHeight + 3} top="crenellated" />}
      <Anchor name="gate" at={[towerOffset + wing + Math.floor(width / 2), 0, 3]} />
    </Group>
  );
}

export { themes };
