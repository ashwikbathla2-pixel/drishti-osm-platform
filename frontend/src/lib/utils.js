// Dependency-free class-name joiner. clsx / tailwind-merge are not installed in
// this project's node_modules, so cn() is implemented directly. It flattens
// nested arrays and drops falsy values (the clsx surface these components use);
// it does not perform Tailwind conflict-resolution, which is cosmetic here.
export function cn(...inputs) {
  return inputs
    .flat(Infinity)
    .filter(Boolean)
    .join(" ");
}
