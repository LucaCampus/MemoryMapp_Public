export class DisjointSet {
  private readonly parents: number[]
  private readonly ranks: number[]

  constructor(size: number) {
    this.parents = Array.from({ length: size }, (_, index) => index)
    this.ranks = Array.from({ length: size }, () => 0)
  }

  find(index: number): number {
    let root = index

    while (this.parents[root] !== root) root = this.parents[root]
    while (this.parents[index] !== index) {
      const parent = this.parents[index]
      this.parents[index] = root
      index = parent
    }

    return root
  }

  union(a: number, b: number): void {
    const rootA = this.find(a)
    const rootB = this.find(b)
    if (rootA === rootB) return

    if (this.ranks[rootA] < this.ranks[rootB]) {
      this.parents[rootA] = rootB
      return
    }

    this.parents[rootB] = rootA
    if (this.ranks[rootA] === this.ranks[rootB]) this.ranks[rootA] += 1
  }
}
