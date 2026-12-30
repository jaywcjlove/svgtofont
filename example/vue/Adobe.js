import { defineComponent, h } from 'vue';

export const Adobe = defineComponent({
  name: 'Adobe',
  props: {
    class: {
      type: String,
      default: ''
    }
  },
  setup(props, { attrs }) {
    return () => h(
      'svg',
      {
        viewBox: '0 0 24 24',
        
        class: `svgtofont ${props.class}`,
        ...attrs
      },
      [
        h('path', {"d": "M14.8679444,3 L23,3 L23,22 L14.8679444,3 Z M1,3 L9.13847222,3 L1,22 L1,3 Z M8.44730556,18.1780547 L12.0030556,10.0019303 L17.1852778,21.9988073 L13.7896389,21.9988073 L12.2389444,18.1780547 L8.44730556,18.1780547 Z", "fill-rule": "evenodd"})
      ]
    );
  }
});
