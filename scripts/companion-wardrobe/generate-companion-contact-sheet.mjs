export function createContactSheetPlan({ poses, combinations }) {
  return combinations.flatMap((combination) =>
    poses.map((pose) => ({
      id: `${combination.id}-${pose}`,
      pose,
      selection: combination.selection,
    })),
  );
}
