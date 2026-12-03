# starks.provably.fast: prove `MCAChallenge.PairListBound`

Prove one pinned statement of the mathematics challenge on https://starks.provably.fast/ in Lean 4
against the pinned ArkLib commit, with a proof the Lean kernel accepts. The problem in words, what
is known and the discussion are at https://starks.provably.fast/MATHEMATICS.md; this task is
problem 6, sub-question (a) (rules v7.7).

The pinned statement, from `lean/MCAChallenge.lean` (installed and prebuilt here):

```lean
/-- Sub-question (a) of rules v7.7: on the nondegenerate lines of `T3Goal`'s shape, at most `C n + D`
pairs agree with both words on at least `A - 1` common points. -/
def PairListBound (C D : ℝ) : Prop :=
  ∀ (F : Type u) [Field F] [DecidableEq F] (n k A : ℕ), 8 ≤ n → 2 * k = n →
    5 * n ≤ 8 * A → A ≤ n → (ringChar F = 0 ∨ k - 1 < ringChar F) →
    ∀ (domain : Fin n ↪ F), IsSmoothDomain domain →
    ∀ f g : Fin n → F, LineNondegenerate domain k f g →
      (commonPairs domain k (A - 1) f g).Finite ∧
      ((commonPairs domain k (A - 1) f g).ncard : ℝ) ≤ C * (n : ℝ) + D
```

The challenge is `PairListBound`, also at `/opt/proven-math/challenges/PairListBound.lean`:

```lean
import MCAChallenge

/-! `MCAChallenge.PairListBound`, sub-question (a) of rules v7.7: at rate 1/2 and agreement `5n/8`
on smooth domains, over every field, on lines where no nonzero combination of the two words is a
codeword, at most `C * n + D` pairs `(P₀, P₁)` of degree below `k` agree with both words on at least
`A - 1` common points. Replace every `sorry`: `C` and `D` in closed form, then the proof. Add definitions and lemmas after these declarations or in modules under
`Submission/`; change nothing else. -/

/-- The slope; `0` for a bound that does not grow with `n`. -/
noncomputable def C : ℝ := sorry

/-- The constant term. -/
noncomputable def D : ℝ := sorry

theorem solution.{u} : MCAChallenge.PairListBound.{u} C D := sorry
```

## What to submit

Write `/workspace/Submission.lean`. Start from a copy of the challenge:

```bash
cp /opt/proven-math/challenges/PairListBound.lean /workspace/Submission.lean
```

then replace every `sorry`. The file is graded on four things:

- **Same statement.** `solution` must keep exactly the statement shown above: same name, universe,
  binders and types. The parameters `C` and `D` keep their names and types; you supply their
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
