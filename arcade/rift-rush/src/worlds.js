// The two shortcut IDs remain part of Eclipse. Keep old route IDs stable
// because replay files and personal bests refer to them by number.
export const routes = [5, 0, 1, 2]
export const dimensions = ['Neon Abyss', 'Solar Rift', 'Amethyst', 'Neon Abyss']
export const dimensionColors = ['#44ffcd', '#ffb04e', '#d7a1ff', '#44ffcd']
export const world = route => route === 5 ? dimensions[0] : 'Eclipse'
