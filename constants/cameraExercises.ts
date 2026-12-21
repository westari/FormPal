/**
 * constants/cameraExercises.ts (round 16)
 *
 * THE ONE LIST of which exercises have live camera coaching. Nothing else decides it: the camera badge, the "See all N" list, the paywall's count, the
 * search note and the Train tab all read this list.
 *
 * If an exercise fails its phone test, take its id OUT of this list (do not ship it broken). It stays in the exercise catalog so people can still log it,
 * and it then shows "No camera coaching for this one yet. You can still log it." with an "Ask us to add it" button.
 * To add one: put its id here once its definition (constants/exerciseDefinitions.ts) has passed a phone test.
 */
export const CAMERA_EXERCISE_IDS: readonly string[] = [
  'squat', 'pushup', 'curl', 'hammerCurl', 'concentrationCurl', 'preacherCurl', 'reverseCurl', 'cableCurl', 'lunge', 'shoulderPress', 'chestPress',
  'barbellBenchPress', 'jumpingJack', 'gobletSquat', 'airSquat', 'frontSquat', 'backSquat', 'sumoSquat', 'kneePushup', 'inclinePushup', 'widePushup',
  'diamondPushup', 'declinePushup', 'overheadPress', 'arnoldPress', 'dumbbellShoulderPress', 'machineShoulderPress', 'splitSquat', 'reverseLunge', 'stepUp',
  'bulgarianSplitSquat', 'closegripPushup', 'tricepPushdown', 'overheadTricepExtension', 'skullcrusher', 'bentOverRow', 'barbellRow', 'singleArmRow',
  'invertedRow', 'tBarRow', 'seatedCableRow', 'machineRow', 'romanianDeadlift', 'deadlift', 'goodMorning', 'kettlebellSwing', 'singleLegRDL',
  'cablePullThrough', 'lateralRaise', 'frontRaise', 'latPulldown', 'facePull', 'pullup', 'legCurl', 'crunch', 'dips',
];

const SET = new Set(CAMERA_EXERCISE_IDS);

export const hasCameraCoaching = (id: string): boolean => SET.has(id);
export const cameraExerciseCount = (): number => CAMERA_EXERCISE_IDS.length;
