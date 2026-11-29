import React from 'react';
import { Platform, View, StyleSheet } from 'react-native';
import Video from 'react-native-video';
import { ViewContent } from '../../ViewContent';
import { ContentFormatUtil } from '../../utils/ContentFormatUtil';

interface VideoViewProps {
    viewContent: ViewContent;
}

export const VideoView: React.FC<VideoViewProps> = ({ viewContent }) => {
    const source = viewContent.get<string>('source', 'url');
    const autoplay = viewContent.get<boolean>('autoplay', 'autoPlay') ?? false;
    const repeat = viewContent.get<boolean>('autoLoop', 'loop') ?? false;
    const muted = viewContent.get<boolean>('isMuted', 'muted') ?? false;
    const legacySource = viewContent.get('source') === undefined && viewContent.get('url') !== undefined;
    const controls = viewContent.get<boolean>('showPlaybackControls', 'controls') ?? legacySource;
    const resizeMode = viewContent.get('scalingMode') === 'scaledToFill' ? 'cover' : 'contain';
    const width = ContentFormatUtil.literalNumber(viewContent.get('width'));
    const height = ContentFormatUtil.literalNumber(viewContent.get('height'));

    if (!source) {
        return null;
    }

    // Android native resources use a bare name. The iOS player looks up the
    // bundle resource by name and extension separately.
    const bundled = viewContent.get('sourceType') === 'local' && !/^(?:[a-z]+:|\/)/i.test(source);
    const extension = bundled && /\.([^./]+)$/.exec(source)?.[1];
    const uri = extension ? source.slice(0, -(extension.length + 1)) : source;
    const videoSource = Platform.OS === 'ios' && extension ? { uri, type: extension } : { uri };

    return (
        <View style={[styles.container, {
            width: width ?? (height === undefined ? '100%' : undefined),
            height,
            aspectRatio: width === undefined || height === undefined ? 16 / 9 : undefined,
        }]}>
            <Video
                source={videoSource}
                style={styles.video}
                resizeMode={resizeMode}
                repeat={repeat}
                paused={!autoplay}
                muted={muted}
                controls={controls}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        alignSelf: 'center',
        overflow: 'hidden',
    },
    video: {
        flex: 1,
    },
});
