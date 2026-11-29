# PM Studio: product hypotheses and implementation choices

The intended users are PMs preparing launches, decision reviews, and feature
walkthroughs. The intended outcomes are less correction work and voluntary reuse.
These are hypotheses. No adoption or output-improvement metric has been collected.

| Gap observed in v0.1 | Change | Evidence still needed |
|---|---|---|
| AI content required copying JSON between tools | Optional in-app structured drafts and scene proposals | Completion rate and correction time with real briefs |
| A source attached to a scene could be mistaken for support for every claim | Exact claim mappings, source-type checks, numeric mappings, verbatim quote checks | Human judgment of whether each source actually supports its claim |
| One draft occupied the workspace | Separate projects, checkpoints, restore, interrupted-edit recovery, conflict detection | Repeated use across different real presentations |
| A product demo consisted mainly of text | Local screenshots in the HTML stage and native PowerPoint pictures | PM review of visual fidelity and presentation usefulness |
| Rule scores could be mistaken for quality gains | Paired benchmark runs and a blind content-review packet | Controlled model runs and independent human preferences |

Generation is optional and requires a user-configured provider. The server keeps
the key, sends only the requested text/evidence, caps output tokens, cancels
requests, and makes no automatic retries. A proposal cannot silently overwrite a
project or change another scene. Existing work survives as a project or checkpoint.

The local architecture avoids introducing a hosted account system or subsidized
inference before usage has been observed. This leaves setup friction unresolved.
Native Google Slides publishing and video production remain separate integration
work. The existing Garden cinematic/TTS workflows are available alongside Studio.

The next useful product evidence would be a set of real recurring PM tasks,
recorded baseline correction time, and reasons people return or stop using it.
The implementation is an instrument for collecting that evidence, not proof of it.
