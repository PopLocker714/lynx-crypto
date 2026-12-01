// The intrinsic getter reads the internal TypedArray kind across realms and ignores
// an own Symbol.toStringTag property. DataView has no TypedArray kind.
export const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype)
export const typedArrayKind = Object.getOwnPropertyDescriptor(
    typedArrayPrototype,
    Symbol.toStringTag
)?.get
