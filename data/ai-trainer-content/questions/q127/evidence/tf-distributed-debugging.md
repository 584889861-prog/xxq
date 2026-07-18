# TensorFlow Distributed Training

Source: https://www.tensorflow.org/guide/distributed_training

> In TensorFlow 2.x, you can execute your programs eagerly, or in a graph using `tf.function`.

> `tf.distribute.Strategy` intends to support both these modes of execution, but works best with `tf.function`.

> Eager mode is only recommended for debugging purposes and not supported for `tf.distribute.TPUStrategy`.

Usage boundary: limits “调试困难” to relative difficulty in graph/distributed contexts; eager debugging has strategy-specific limits.
