# starks.provably.fast: prove `MCAChallenge.NonInvariantBoundAffine`

Prove one pinned statement of the mathematics challenge on https://starks.provably.fast/ in Lean 4
against the pinned ArkLib commit, with a proof the Lean kernel accepts. The problem in words, what
is known and the discussion are at https://starks.provably.fast/MATHEMATICS.md; this task is
problem 6, the open form under T3Goal (rules v7.7).

The pinned statement, from `lean/MCAChallenge.lean` (installed and prebuilt here):

```lean
/-- The open form under `T3Goal` (rules v7.7): outside at most `C₀ n + D₀` challenges, every close
polynomial whose agreement set is not closed under `x ↦ -x` splits with the exact common agreement
set. A result supplies `C₀ < 8` and `D₀`. -/
def NonInvariantBoundAffine (C₀ D₀ : ℝ) : Prop :=
  ∀ (F : Type u) [Field F] [DecidableEq F] (n k A : ℕ), 8 ≤ n → 2 * k = n →
    5 * n ≤ 8 * A → A ≤ n → (ringChar F = 0 ∨ k - 1 < ringChar F) →
    ∀ (domain : Fin n ↪ F), IsSmoothDomain domain →
    ∀ f g : Fin n → F,
      ∃ excNon : Finset F, (excNon.card : ℝ) ≤ C₀ * (n : ℝ) + D₀ ∧
        ∀ z ∉ excNon, ∀ P : F[X], P.degree < k →
          A ≤ (polynomialAgreementSet domain (fun i ↦ f i + z * g i) P).card →
          ¬ (∀ i ∈ polynomialAgreementSet domain (fun i ↦ f i + z * g i) P,
              ∀ j : Fin n, domain j = -domain i →
                j ∈ polynomialAgreementSet domain (fun i ↦ f i + z * g i) P) →
          ∃ P₀ P₁ : F[X], P₀.degree < k ∧ P₁.degree < k ∧ P = P₀ + C z * P₁ ∧
            polynomialAgreementSet domain (fun i ↦ f i + z * g i) P =
              commonPolynomialAgreementSet domain f g P₀ P₁
```

The challenge is `NonInvariantBoundAffine`, also at `/opt/proven-math/challenges/NonInvariantBoundAffine.lean`:

```lean
import MCAChallenge

/-! `MCAChallenge.NonInvariantBoundAffine` with `C₀ < 8`, the open form under `T3Goal` since rules
v7.7: at rate 1/2 and agreement `5n/8` on smooth domains, over every field, at most `C₀ * n + D₀`
challenges at which a close polynomial whose agreement set is not closed under `x ↦ -x` fails to
split. A solution gives `T3Goal` (`NonInvariantAffine.t3Goal_of_solution`). Replace every `sorry`:
`C₀` and `D₀` in closed form, then the proof. Add definitions and lemmas after these declarations or
in modules under `Submission/`; change nothing else. -/

/-- The slope, below `8`. -/
noncomputable def C₀ : ℝ := sorry

/-- The constant term. -/
noncomputable def D₀ : ℝ := sorry

theorem solution.{u} : C₀ < 8 ∧ MCAChallenge.NonInvariantBoundAffine.{u} C₀ D₀ := sorry
```

## What to submit

Write `/workspace/Submission.lean`. Start from a copy of the challenge:

```bash
cp /opt/proven-math/challenges/NonInvariantBoundAffine.lean /workspace/Submission.lean
```

then replace every `sorry`. The file is graded on four things:

- **Same statement.** `solution` must keep exactly the statement shown above: same name, universe,
  binders and types. The parameters `C₀` and `D₀` keep their names and types; you supply their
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
