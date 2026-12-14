import type { ActionType, Viewer, VisibilityItem } from './domain'

type IsLiteralUnion<T extends string> = string extends T ? false : true
type MustBeTrue<T extends true> = T

export type ActionTypeIsALiteralUnion = MustBeTrue<IsLiteralUnion<ActionType>>
export type ViewerIsALiteralUnion = MustBeTrue<IsLiteralUnion<Viewer>>
export type VisibilityItemIsALiteralUnion = MustBeTrue<IsLiteralUnion<VisibilityItem>>
