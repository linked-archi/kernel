# Releasing the kernel

This repository publishes `@linked.archi/kernel` to public npm. The root `package.json` sets the
release version. la-gram, the workspace and Metamodel Studio qualify the same kernel archive.

## Pack and qualify

From the reviewed source revision, use Node 22 or later and the repository lockfile.

```sh
npm ci
npm run typecheck
npm test
mkdir -p dist/npm
npm pack --ignore-scripts --pack-destination dist/npm
shasum -a 256 dist/npm/linked.archi-kernel-0.1.5.tgz
```

Use the version from the manifest in the filename. Record the source revision and archive digest.
Install the archive in the consumers and verify their conformance checks, including workspace
`test:interop` against a la-gram build with the same kernel. [Consumer integration](README.md#use)

## Publish and verify

After review of the exact archive, sign in with an account that can publish under `@linked.archi`.

```sh
npm login --scope=@linked.archi --registry=https://registry.npmjs.org/
npm publish ./dist/npm/linked.archi-kernel-0.1.5.tgz --ignore-scripts --access public \
  --registry=https://registry.npmjs.org/
mkdir -p dist/npm/registry
npm pack @linked.archi/kernel@0.1.5 --ignore-scripts --pack-destination dist/npm/registry \
  --registry=https://registry.npmjs.org/
cmp dist/npm/linked.archi-kernel-0.1.5.tgz dist/npm/registry/linked.archi-kernel-0.1.5.tgz
```

Qualify clean installs of the exact registry version in the consumers. For the joint Phase C
release, the kernel is first, followed by the platform's six renderers and the Studio engine.
