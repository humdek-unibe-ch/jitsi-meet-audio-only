// @ts-ignore
import * as ebml from 'ts-ebml/dist/EBML.min.js';

import { IStore } from '../../../app/types';
import { getRoomName } from '../../../base/conference/functions';
import { isMobileBrowser } from '../../../base/environment/utils';
import { browser } from '../../../base/lib-jitsi-meet';
import { MEDIA_TYPE } from '../../../base/media/constants';
import { getLocalTrack, getTrackState } from '../../../base/tracks/functions';
import logger from '../../logger';

interface ISelfRecording {
    on: boolean;
    withVideo: boolean;
}

interface ILocalRecordingManager {
    addAudioTrackToLocalRecording: (track: MediaStreamTrack) => void;
    audioContext: AudioContext | undefined;
    audioDestination: MediaStreamAudioDestinationNode | undefined;
    fileHandle: FileSystemFileHandle | undefined;
    firstChunk: Blob | undefined;
    getFilename: () => string;
    initializeAudioMixer: () => void;
    isRecordingLocally: () => boolean;
    isSupported: () => boolean;
    mediaType: string;
    mixAudioStream: (stream: MediaStream) => void;
    recorder: MediaRecorder | undefined;
    roomName: string;
    selfRecording: ISelfRecording;
    startLocalRecording: (store: IStore, onlySelf: boolean) => Promise<void>;
    startTime: number | undefined;
    stopLocalRecording: () => void;
    stream: MediaStream | undefined;
    writableStream: FileSystemWritableFileStream | undefined;
}

/**
 * After a lot of trial and error, this is the preferred media type for
 * local recording. It is the only one that works across all platforms, with the
 * only caveat being that the resulting file wouldn't be seekable.
 *
 * We solve that by fixing the first Blob in order to reserve the space for the
 * corrected metadata, and after the recording is done, we do it again, this time with
 * the real duration, and overwrite the first part of the file.
 */
const PREFERRED_MEDIA_TYPE = 'audio/webm;codecs=opus';


const LocalRecordingManager: ILocalRecordingManager = {
    recorder: undefined,
    stream: undefined,
    audioContext: undefined,
    audioDestination: undefined,
    roomName: '',
    selfRecording: {
        on: false,
        withVideo: false
    },
    firstChunk: undefined,
    fileHandle: undefined,
    startTime: undefined,
    writableStream: undefined,

    get mediaType() {
        return PREFERRED_MEDIA_TYPE;
    },

    /**
     * Initializes audio context used for mixing audio tracks.
     *
     * @returns {void}
     */
    initializeAudioMixer() {
        this.audioContext = new AudioContext();
        this.audioDestination = this.audioContext.createMediaStreamDestination();
    },

    /**
     * Mixes multiple audio tracks to the destination media stream.
     *
     * @param {MediaStream} stream - The stream to mix.
     * @returns {void}
     * */
    mixAudioStream(stream) {
        if (stream.getAudioTracks().length > 0 && this.audioDestination) {
            this.audioContext?.createMediaStreamSource(stream).connect(this.audioDestination);
        }
    },

    /**
     * Adds audio track to the recording stream.
     *
     * @param {MediaStreamTrack} track - The track to be added.
     * @returns {void}
     */
    addAudioTrackToLocalRecording(track) {
        if (this.selfRecording.on) {
            return;
        }
        if (track) {
            const stream = new MediaStream([ track ]);

            this.mixAudioStream(stream);
        }
    },

    /**
     * Returns a filename based ono the Jitsi room name in the URL and timestamp.
     *
     * @returns {string}
     * */
    getFilename() {
        const now = new Date();
        const timestamp = now.toISOString();

        return `${this.roomName}_${timestamp}`;
    },

    /**
     * Stops local recording.
     *
     * @returns {void}
     * */
    stopLocalRecording() {
        this.recorder?.stop();
    },

    /**
     * Starts a local recording.
     *
     * @param {IStore} store - The redux store.
     * @param {boolean} onlySelf - Whether to record only self streams.
     * @returns {void}
     */
    async startLocalRecording(store, onlySelf) {
        const { getState } = store;

        this.roomName = getRoomName(getState()) ?? '';

        // Get a handle to the file we are going to write.
        const options = {
            startIn: 'downloads',
            suggestedName: `${this.getFilename()}.webm`,
        };

        // @ts-expect-error
        this.fileHandle = await window.showSaveFilePicker(options);
        this.writableStream = await this.fileHandle?.createWritable();

        this.selfRecording.on = onlySelf;
        const tracks = getTrackState(getState());

        if (onlySelf) {
            const audioTrack: MediaStreamTrack | undefined = getLocalTrack(tracks, MEDIA_TYPE.AUDIO)?.jitsiTrack?.track;

            if (!audioTrack) {
                throw new Error('NoLocalStreams');
            }

            this.selfRecording.withVideo = false;
            this.stream = new MediaStream([ audioTrack.clone() ]);
        } else {
            // Audio only: mix the audio tracks the conference already has (local and remote),
            // so no tab or screen capture is needed. Later tracks are added by the middleware.
            this.initializeAudioMixer();
            await this.audioContext?.resume();

            // A silent source keeps the recorder writing while nobody is unmuted yet;
            // without any input the file stays empty.
            const silence = this.audioContext!.createConstantSource();

            silence.offset.value = 0;
            silence.connect(this.audioDestination!);
            silence.start();

            tracks
                .filter(t => t.mediaType === MEDIA_TYPE.AUDIO && t.jitsiTrack?.track)
                .forEach(t => this.addAudioTrackToLocalRecording(t.jitsiTrack.track));

            this.stream = new MediaStream(this.audioDestination?.stream.getAudioTracks() || []);
        }

        this.recorder = new MediaRecorder(this.stream, {
            // @ts-ignore
            audioBitrateMode: 'constant',
            mimeType: this.mediaType
        });

        // Serialize all chunk writes so the stop handler can await them before closing the
        // stream. Without this, the stop event fires concurrently with the last dataavailable
        // callback's async fixDuration call, and close() races the write — leaving an empty
        // file for recordings shorter than the 5-second timeslice.
        let writeQueue: Promise<void> = Promise.resolve();

        this.recorder.addEventListener('dataavailable', e => {
            if (e.data && e.data.size > 0) {
                const chunk = e.data;

                writeQueue = writeQueue.then(async () => {
                    let data = chunk;

                    if (!this.firstChunk) {
                        this.firstChunk = data = await fixDuration(chunk, 864000000); // Reserve 24h.
                    }

                    await this.writableStream?.write(data);
                });
            }
        });

        this.recorder.addEventListener('start', () => {
            this.startTime = Date.now();
        });

        this.recorder.addEventListener('stop', async () => {
            const duration = Date.now() - this.startTime!;

            this.stream?.getTracks().forEach((track: MediaStreamTrack) => track.stop());

            this.recorder = undefined;
            this.audioContext?.close();
            this.audioContext = undefined;
            this.audioDestination = undefined;
            this.startTime = undefined;
            this.stream = undefined;
            this.selfRecording.on = false;
            this.selfRecording.withVideo = false;

            // Wait for all pending dataavailable writes before closing the stream.
            await writeQueue;

            if (this.writableStream) {
                try {
                    if (this.firstChunk) {
                        await this.writableStream.seek(0);
                        await this.writableStream.write(await fixDuration(this.firstChunk!, duration));
                    }
                    await this.writableStream.close();
                } catch (e) {
                    logger.error('Error while writing to the local recording file', e);
                } finally {
                    this.firstChunk = undefined;
                    this.fileHandle = undefined;
                    this.writableStream = undefined;
                }
            }
        });

        this.recorder.start(5000);
    },

    /**
     * Whether or not local recording is supported.
     *
     * @returns {boolean}
     */
    isSupported() {
        return browser.isChromiumBased()
            && !browser.isElectron()
            && !browser.isReactNative()
            && !isMobileBrowser()

            // @ts-expect-error
            && typeof window.showSaveFilePicker !== 'undefined'
            && MediaRecorder.isTypeSupported(PREFERRED_MEDIA_TYPE);
    },

    /**
     * Whether or not we're currently recording locally.
     *
     * @returns {boolean}
     */
    isRecordingLocally() {
        return Boolean(this.recorder);
    }

};

/**
 * Fixes the duration in the WebM container metadata.
 * Note: cues are omitted.
 *
 * @param {Blob} data - The first Blob of WebM data.
 * @param {number} duration - Actual duration of the video in milliseconds.
 * @returns {Promise<Blob>}
 */
async function fixDuration(data: Blob, duration: number): Promise<Blob> {
    const decoder = new ebml.Decoder();
    const reader = new ebml.Reader();

    reader.logging = false;
    reader.drop_default_duration = false;

    const dataBuf = await data.arrayBuffer();
    const elms = decoder.decode(dataBuf);

    for (const elm of elms) {
        reader.read(elm);
    }
    reader.stop();

    const newMetadataBuf = ebml.tools.makeMetadataSeekable(
        reader.metadatas,
        duration,
        [] // No cues
    );

    const body = new Uint8Array(dataBuf).subarray(reader.metadataSize);

    // @ts-ignore
    return new Blob([ newMetadataBuf, body ], { type: data.type });
}

export default LocalRecordingManager;
