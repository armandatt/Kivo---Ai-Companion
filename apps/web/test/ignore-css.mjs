// Web tests run components under Node: a stylesheet import (KaTeX's CSS in
// tex.tsx) is a bundler's job, so here it is an empty module.
import { register } from 'node:module'
register('data:text/javascript,export async function load(url, context, next) { if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true }; return next(url, context) }')
