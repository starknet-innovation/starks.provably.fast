#!/usr/bin/env bash
# There is no oracle: the target is open. This submits the challenge unchanged (every proof is
# sorry), a negative control that must score 0.
set -euo pipefail
cp /opt/proven-math/challenges/NonInvariantBoundAffine.lean /workspace/Submission.lean
echo "placed the unchanged challenge NonInvariantBoundAffine (negative control)"
