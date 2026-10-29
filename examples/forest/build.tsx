import { Box, Cylinder, Grid, Group, pattern, Sphere, Translate, useContext, createContext } from "@mortar-build/core";

const Seed = createContext(0, "TreeSeed");

/** One tree; its height and crown size vary with its index so a forest doesn't look copy-pasted. */
function Tree(props: { index: number; wood: "oak" | "birch" | "spruce" }) {
  const salt = useContext(Seed) + props.index * 7919;
  const height = 4 + (salt % 4);
  const crown = 2 + ((salt >> 3) % 2);
  const leaves = `${props.wood}_leaves[persistent=true]`;
  return (
    <Group>
      <Box from={[crown, 0, crown]} to={[crown, height, crown]} material={`${props.wood}_log`} />
      {props.wood === "spruce" ? (
        <>
          <Cylinder at={[crown, height - 2, crown]} radius={crown + 0.5} height={2} material={leaves} />
          <Cylinder at={[crown, height, crown]} radius={crown - 0.5} height={2} material={leaves} />
        </>
      ) : (
        <Sphere center={[crown, height + 1, crown]} radius={crown + 0.4} material={leaves} />
      )}
      <Translate by={[crown, height, crown]}>
        <Box size={[1, 1, 1]} material={`${props.wood}_log`} />
      </Translate>
    </Group>
  );
}

/** A small mixed forest on a mossy floor: 12 trees laid out with <Grid>, each varied by its index. */
export default function Forest() {
  const woods = ["oak", "birch", "spruce"] as const;
  return (
    <Seed.Provider value={3}>
      <Box size={[30, 1, 24]} material={pattern({ grass_block: 6, moss_block: 2, coarse_dirt: 1, podzol: 1 })} />
      <Group at={[1, 1, 1]}>
        <Grid cols={4} gap={1}>
          {Array.from({ length: 12 }, (_, i) => (
            <Tree index={i} wood={woods[(i * 5) % 3]!} />
          ))}
        </Grid>
      </Group>
    </Seed.Provider>
  );
}
