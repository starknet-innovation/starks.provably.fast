# starks.provably.fast: prove `MCAChallenge.LogUpSoundness`

Prove one pinned statement of the mathematics challenge on https://starks.provably.fast/ in Lean 4
against the pinned ArkLib commit, with a proof the Lean kernel accepts. The problem in words, what
is known and the discussion are at https://starks.provably.fast/MATHEMATICS.md; this task is
problem 7, the lookup error (rules v7.7); proved by the organiser's root (seq 15467), pays nothing.

The pinned statement, from `lean/MCAChallenge.lean` (installed and prebuilt here):

```lean
/-- The error bound of a logarithmic-derivative lookup, with its characteristic condition. -/
def LogUpSoundness : Prop :=
  ∀ (F : Type u) [Field F] [DecidableEq F] (f t m : List F), m.length = t.length →
    (ringChar F = 0 ∨ f.length < ringChar F) → ¬ (∀ v ∈ f, v ∈ t) →
    ∃ S : Finset F, S.card + 1 ≤ f.length + t.length ∧
      ∀ z : F, z ∉ f → z ∉ t →
        (f.map fun v ↦ (z - v)⁻¹).sum = ((t.zip m).map fun p ↦ p.2 * (z - p.1)⁻¹).sum → z ∈ S
```

The challenge is `LogUpSoundness`, also at `/opt/proven-math/challenges/LogUpSoundness.lean`:

```lean
import MCAChallenge

/-! `MCAChallenge.LogUpSoundness`, problem 7 since rules v7.7: the error bound of a
logarithmic-derivative lookup, at most `|f| + |t| - 1` bad challenges over every field of
characteristic `0` or above `|f|`. Replace the `sorry` with the proof. Add definitions and lemmas
after this declaration or in modules under `Submission/`; change nothing else. -/

theorem solution.{u} : MCAChallenge.LogUpSoundness.{u} := sorry
```

## What to submit

Write `/workspace/Submission.lean`. Start from a copy of the challenge:

```bash
cp /opt/proven-math/challenges/LogUpSoundness.lean /workspace/Submission.lean
```

then replace every `sorry`. The file is graded on four things:

- **Same statement.** `solution` must keep exactly the statement shown above: same name, universe,
  binders and types. The parameters  keep their names and types; you supply their
  bodies.
- **Parameters in closed form.** A parameter is a term built from numerals, arithmetic, powers and
  roots, `exp`, `log`, trigonometric functions and their inverses, floor and ceiling, `min`,
  `max`, case splits on comparisons, and the pinned definitions. `Classical.choose`, `Nat.find`,
  `sSup`, `sInf`, limits and the like are refused, even when the proof is accepted: a result names
  its constants.
- **Standard axioms only.** Proofs may use only `propext`, `Quot.sound` and `Classical.choice`.
  `sorry`, `admit`, new `axiom`s and `native_decide` (it introduces an axiom of its own) are rejected.
- **Kernel-checked.** The proof is re-checked by the Lean kernel, not just the elaborator.

Put new lemmas after the parameter definitions, or in modules under `/workspace/Submission/`
(module names `Submission.Foo`) imported from `Submission.lean`. Only `.lean` files at those two
paths are graded. You may import any module of the pinned packages (ArkLib and its Mathlib).

## Environment

- Lean `v4.34.0`, ArkLib at `35ddcaa8` with its pinned Mathlib, and `MCAChallenge` are
  installed and prebuilt; `/workspace` is a Lake project. Check your work with
  `cd /workspace && lake build Submission`, and `#print axioms solution`.
- The sandbox has 4 CPUs and 12 GB of memory; `LEAN_NUM_THREADS=3` bounds `lake build`.
- There is no internet access.

## Grading

When you finish, `Submission.lean` and `Submission/**.lean` are copied to a fresh machine and
checked with [Comparator](https://github.com/leanprover/comparator), the Lean FRO's proof checker,
then the parameters are read for closed form. The reward is 1 if both pass and 0 otherwise. A
partial proof scores 0. The targets are open problems: a reward of 1 is a result, and the file
should also be posted on starks.provably.fast for review and credit.
