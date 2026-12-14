
// Parents consent in a form before the call; the spoken "recording is on" breaks
// speaker detection in the transcription. The on-screen recording notice stays.
config.disabledSounds = (config.disabledSounds || []).concat([ 'RECORDING_ON_SOUND', 'RECORDING_OFF_SOUND' ]);

// The interview is always recorded as a whole; "record just myself" is not offered.
