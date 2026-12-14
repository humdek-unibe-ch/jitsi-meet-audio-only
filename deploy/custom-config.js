
// Parents consent in a form before the call; the spoken "recording is on" breaks
// speaker detection in the transcription. The on-screen recording notice stays.
config.disabledSounds = (config.disabledSounds || []).concat([ 'RECORDING_ON_SOUND', 'RECORDING_OFF_SOUND' ]);

// The interview is always recorded as a whole; "record just myself" is not offered.
config.localRecording = Object.assign({}, config.localRecording, { disableSelfRecording: true });

// Parents join in the browser: never offer or push the store app.
config.disableDeepLinking = true;
config.deeplinking = Object.assign({}, config.deeplinking, { disabled: true });
