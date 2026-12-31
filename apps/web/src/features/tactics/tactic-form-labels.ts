export const tacticFormLabelsOf = ({
  isNew,
  savesAsNew,
  name,
}: {
  readonly isNew: boolean;
  readonly savesAsNew: boolean;
  readonly name: string;
}) => {
  if (isNew) {
    return { title: "Add Tactic", submitLabel: "Add Tactic" };
  }

  return {
    title: `Edit ${name}`,
    submitLabel: savesAsNew ? "Save as new Tactic" : "Save changes",
  };
};
