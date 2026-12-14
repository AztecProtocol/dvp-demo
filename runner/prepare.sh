#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
toolchain=$(cd "$(dirname "$(command -v aztec)")/.." && pwd)
node -e 'if(require(process.argv[1]).version!=="6.0.0")throw Error("Expected Aztec 6.0.0")' "$toolchain/package.json"
if [[ ! -e node_modules ]]; then ln -s "$toolchain/node_modules" node_modules; fi
mkdir -p .state/artifacts
(cd ../contracts && aztec compile)
for asset in ccb-CCB stablecoin-Stablecoin settlement-Settlement lending-Lending demo_product-DemoProduct; do
  cp "../contracts/target/$asset.json" ".state/artifacts/$asset.json"
done
(cd .state && aztec codegen artifacts --outdir bindings --force)
archive=alejoamiras-private-fee-juice-6.0.0.tgz
expected_sha512=1d991ccef0cea62aca0e2ed557f8bd156b53996a28221aa1773d83c92f46a5e85e21c28717be1d76f3c9b9ceedeb71a12515bad6070b99389f582c75bd2d6a52
(
  cd .state
  if [[ ! -f "$archive" ]]; then npm pack @alejoamiras/private-fee-juice@6.0.0 --silent; fi
  echo "$expected_sha512  $archive" | sha512sum -c -
  mkdir -p wrapper
  tar -xzf "$archive" --strip-components=1 -C wrapper
)
