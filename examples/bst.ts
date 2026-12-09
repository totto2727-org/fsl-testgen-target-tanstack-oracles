// Recursive pointer-based Binary Search Tree (BST) implementation.

export interface BstNode {
  key: number;
  left: BstNode | null;
  right: BstNode | null;
}

export class BinarySearchTree {
  private root: BstNode | null = null;
  private count = 0;

  insert(key: number): boolean {
    if (this.root === null) {
      this.root = { key, left: null, right: null };
      this.count += 1;
      return true;
    }

    let current: BstNode = this.root;
    while (true) {
      if (key === current.key) {
        return false;
      }
      if (key < current.key) {
        if (current.left === null) {
          current.left = { key, left: null, right: null };
          this.count += 1;
          return true;
        }
        current = current.left;
      } else {
        if (current.right === null) {
          current.right = { key, left: null, right: null };
          this.count += 1;
          return true;
        }
        current = current.right;
      }
    }
  }

  remove(key: number): boolean {
    const result = this.removeNode(this.root, key);
    if (!result.removed) {
      return false;
    }
    this.root = result.node;
    this.count -= 1;
    return true;
  }

  private removeNode(
    node: BstNode | null,
    key: number,
  ): { node: BstNode | null; removed: boolean } {
    if (node === null) {
      return { node: null, removed: false };
    }

    if (key < node.key) {
      const res = this.removeNode(node.left, key);
      if (!res.removed) return { node, removed: false };
      node.left = res.node;
      return { node, removed: true };
    }

    if (key > node.key) {
      const res = this.removeNode(node.right, key);
      if (!res.removed) return { node, removed: false };
      node.right = res.node;
      return { node, removed: true };
    }

    // Case 1: Leaf node
    if (node.left === null && node.right === null) {
      return { node: null, removed: true };
    }

    // Case 2: Single child
    if (node.left === null) {
      return { node: node.right, removed: true };
    }
    if (node.right === null) {
      return { node: node.left, removed: true };
    }

    // Case 3: Two children — replace with in-order successor (minimum of right subtree)
    const successor = this.findMinNode(node.right);
    node.key = successor.key;
    const pruned = this.removeNode(node.right, successor.key);
    node.right = pruned.node;
    return { node, removed: true };
  }

  private findMinNode(node: BstNode): BstNode {
    let current = node;
    while (current.left !== null) {
      current = current.left;
    }
    return current;
  }

  has(key: number): boolean {
    let current = this.root;
    while (current !== null) {
      if (key === current.key) return true;
      current = key < current.key ? current.left : current.right;
    }
    return false;
  }

  min(): number | null {
    if (this.root === null) return null;
    return this.findMinNode(this.root).key;
  }

  max(): number | null {
    if (this.root === null) return null;
    let current = this.root;
    while (current.right !== null) {
      current = current.right;
    }
    return current.key;
  }

  size(): number {
    return this.count;
  }

  inOrder(): number[] {
    const out: number[] = [];
    const visit = (node: BstNode | null): void => {
      if (node === null) return;
      visit(node.left);
      out.push(node.key);
      visit(node.right);
    };
    visit(this.root);
    return out;
  }

  isValidBst(): boolean {
    let visited = 0;
    const check = (
      node: BstNode | null,
      lower: number | null,
      upper: number | null,
    ): boolean => {
      if (node === null) return true;
      if (lower !== null && node.key <= lower) return false;
      if (upper !== null && node.key >= upper) return false;
      visited += 1;
      return (
        check(node.left, lower, node.key) &&
        check(node.right, node.key, upper)
      );
    };
    return check(this.root, null, null) && visited === this.count;
  }
}
