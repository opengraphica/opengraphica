<template>
    <teleport to="#og-popover-container">
        <transition
            name="og-transition-fade"
            @after-leave="emit('hidden')"
        >
            <div
                v-if="visible"
                v-pointer.down.window="onPointerDownWindow"
                v-pointer.up.window="onPointerUpWindow"
                ref="popover"
                class="og-popover og-transition-fast"
                :class="['og-popover--' + placement]"
                :style="{ ...floatingStyles, zIndex }"
            >
                <div
                    v-if="props.arrow"
                    ref="floatingArrow"
                    class="og-popover__arrow"
                    :style="{
                        position: 'absolute',
                        left:
                            middlewareData.arrow?.x != null
                                ? `${middlewareData.arrow.x}px`
                                : '',
                        top:
                            middlewareData.arrow?.y != null
                                ? `${middlewareData.arrow.y}px`
                                : '',
                    }"
                />
                <slot />
            </div>
        </transition>
    </teleport>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { arrow, flip, offset, shift, useFloating } from '@floating-ui/vue';

import vPointer from '@/directives/pointer';

import type { PropType, Ref } from 'vue';
import type { Placement } from '@floating-ui/vue';

const props = defineProps({
    arrow: {
        type: Boolean,
        default: false,
    },
    offset: {
        type: Number,
    },
    placement: {
        type: String as PropType<Placement>,
    },
    reference: {
        type: Object as PropType<HTMLElement | undefined>,
        default: undefined,
    },
    visible: {
        type: Boolean,
        default: false,
    }
});

const emit = defineEmits<{
    (e: 'update:visible', visible: boolean): void;
    (e: 'hidden'): void;
}>();

const popover = ref<HTMLDivElement>();
const floatingArrow = ref<HTMLDivElement>();
const zIndex = ref<string | undefined>();

const { floatingStyles, middlewareData, placement, update } = useFloating(
    computed(() => props.reference),
    popover,
    {
        placement: computed(() => props.placement),
        middleware: [
            arrow({
                element: floatingArrow
            }),
            offset(props.offset != null ? props.offset : (props.arrow ? 6 : 0)),
            flip({
                fallbackAxisSideDirection: 'end',
                fallbackPlacements: [
                    'bottom-start', 'bottom', 'bottom-end',
                    'top-start', 'top', 'top-end',
                    'left-start', 'left', 'left-end',
                    'right-start', 'right', 'right-end',
                ]
            }),
            shift(),
        ],
    },
);

watch(() => props.visible, () => {
    if (props.visible) {
        if (props.reference?.closest) {
            const zIndexParent = props.reference.closest('[style*="z-index"]') as HTMLElement;
            if (zIndexParent) {
                zIndex.value = (parseFloat(zIndexParent.style.zIndex) + 1000).toFixed(0);
            } else {
                zIndex.value = undefined;
            }
        }
    } else {
        zIndex.value = undefined;
    }
});

function onPointerDownWindow(event: PointerEvent) {
    hideIfClickedOutsidePopover(event);
}

function onPointerUpWindow(event: PointerEvent) {
    hideIfClickedOutsidePopover(event);
}

function hideIfClickedOutsidePopover(event: PointerEvent) {
    if (!popover.value || !event.target || !props.visible) return;
    if (
        !popover.value.contains(event.target as HTMLElement)
        && !props.reference?.contains(event.target as HTMLElement)
        && props.visible
    ) {
        emit('update:visible', false);
    }
}

defineExpose({
    updatePlacement: update,
})

</script>