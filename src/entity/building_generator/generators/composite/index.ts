export type {
    DoorPlacementKind,
    PlacedDoorSpec,
    PlacedElevatorSpec,
    PlacedLadderSpec,
    PlacedPropSpec,
    PlacedSlopeSpec,
    PropAttachmentMode,
    SocketDir,
    Vec3Tuple,
    VerifiedPathCategory,
    VerifiedPathSpec,
} from './types.ts'
export {createVoxelCanvas, type VoxelCanvas} from './canvas.ts'
export {
    buildAndVerifyParkourConnection,
    buildAndVerifyWalkConnection,
    buildDoorFrame,
    computeWalkReachability,
    findVoxelPath,
    verifySlopeEdges,
    type NavTrack,
    type WalkReachabilityField,
} from './navigation.ts'
export {propAttachmentModeOf, snapPropsToSurfaces, verifyPropAttachment} from './prop_snapper.ts'
