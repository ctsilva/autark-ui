// Autark UI: state, shared links and linked views for Autark apps.
//
//   codecs.ts    fields: how each setting is written to a URL parameter and read back
//   choices.ts   the state model: one immutable snapshot of the settings, with change events
//   url.ts       keep the URL (query or hash) and the model in step, with Back and Forward
//   controls.ts  button groups for choice and list fields
//   selection.ts linked views: selection and hover shared between plots and maps
//   latest.ts    guards against asynchronous results that a newer request made obsolete
//   brush.ts     tell a brush being dragged from a finished one
export { choice, custom, flag, integer, list, numbers, omitDefault, optional, type Codec, type Choice, type ChoiceList } from './codecs.js';
export { choices, type Choices, type Fields, type Values, type ChangeOptions, type HistoryMode } from './choices.js';
export { bindQuery, bindUrl, type UrlOptions } from './url.js';
export { segmented, toggles } from './controls.js';
export { linked, linkedSelection } from './selection.js';
export { Latest, Opening, type Current } from './latest.js';
export { onBrushEnd } from './brush.js';
