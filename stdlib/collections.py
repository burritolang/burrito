from runtime.operators import equal
from stdlib.dispatch import overload
from runtime.values import mutates
from copy import copy
from runtime.values import ShallowCopy
from runtime.values import preserves
import builtins

@overload(values=[list, tuple, set, dict])
def length(values):
    # validate input source
    if type(values) not in (list, tuple, set, dict):
        raise TypeError("length() function only works with lists, tuples, sets, and dictionaries")

    # count the number of elements
    count = 0
    for value in values:
        count += 1

    return count

def isempty(values):
    # validate input source
    if type(values) not in (list, tuple, set, dict):
        raise TypeError("isempty() function only works with lists, tuples, sets, and dictionaries")

    return not values

@overload(source=[list, tuple, set, dict])
def contains(source, target):
    # validate input source
    if not isinstance(source, (list, tuple, set, dict)):
        raise TypeError("contains() function only works with lists, tuples, sets, and dictionaries")

    # early return - empty source, empty target
    if isempty(source):
        return False
    if isinstance(target, (list, tuple, set, dict)) and isempty(target):
        return False

    # check for an individual target's membership
    if not isinstance(target, (list, tuple, set, dict)):
        for entry in source:
            if equal(entry, target):
              return True
        return False
    else:
        if (
                isinstance(source, (list, tuple))
                and isinstance(target, (list, tuple))
                and type(source) is type(target)
        ):
            # early return - mismatch in length
            source_length = length(source)
            target_length = length(target)

            if source_length < target_length:
                return False

            for index in range(source_length - target_length + 1):
                if equal(source[index:index + target_length], target):
                    return True
            return False

        if isinstance(source, set) and isinstance(target, set):
            # early return - mismatch in length
            source_length = length(source)
            target_length = length(target)

            if source_length < target_length:
                return False

            unseen = list(source)
            for target_value in target:
                found = False
                for index, source_value in builtins.enumerate(unseen):
                    if equal(target_value, source_value):
                        found = True
                        unseen.pop(index)
                        break
                if not found:
                    return False
            return True

        if isinstance(source, dict) and isinstance(target, dict):
            # early return - mismatch in length
            source_length = length(source)
            target_length = length(target)

            if source_length < target_length:
                return False

            unseen = list(source.items())
            for target_key, target_value in target.items():
                found = False
                for index, (source_key, source_value) in builtins.enumerate(unseen):
                    if equal(target_key, source_key):
                        if equal(target_value, source_value):
                            found = True
                            unseen.pop(index)
                            break

                if not found:
                    return False

            return True
        return False

@overload(source=[list, tuple, set, dict])
def items(source):
    if not isinstance(source, (list, tuple, set, dict)):
        raise TypeError("items() requires a collection to function, including lists, tuples, sets and dictionaries")

    if isinstance(source, (list, tuple)):
        result = []
        for index, element in builtins.enumerate(source):
            result.append((index, element))
        return result

    if isinstance(source, set):
        result = []
        for element in source:
            result.append(element)
        return result

    if isinstance(source, dict):
        result = []
        for key, element in source.items():
            result.append((key, element))
        return result

@overload(collection=[list, set, dict])
@mutates("collection")
def push(collection, *values):
    if not isinstance(collection, (list, set, dict)):
        raise TypeError("push() function requires a collection to function (list, set, or dictionary)")
    if isinstance(collection, set):
        for value in values:
            try:
                hash(value)
            except TypeError:
                raise TypeError("For sets, all elements to be pushed requires to be hashable")
    if isinstance(collection, dict):
        for value in values:
            if not isinstance(value, tuple):
                raise TypeError("For dictionaries, all elements to be pushed must be a tuple")
            if length(value) != 2:
                raise ValueError("For dictionaries, each element must contain a value and a value")

            key = value[0]
            try:
                hash(key)
            except TypeError:
                raise TypeError("For dictionary, the keys need to be hashable")

    if isinstance(collection, list):
        for value in values:
            collection.append(value)
    if isinstance(collection, set):
        for value in values:
            collection.add(value)
    if isinstance(collection, dict):
        for key, value in values:
            collection[key] = value

@mutates("source")
def pop(source, *, key=None, keys=None, value=None, values=None, limit=1, match="all"):
    if type(source) is tuple:
        raise TypeError("pop() doesn't support tuples, as they are not mutable")
    if type(source) is set and (key is not None or keys is not None):
        raise ValueError("sets are not indexable")
    if not type(source) in (list, set, dict):
        raise TypeError("pop() only accepts lists, sets, and dictionaries as input type")

    if key is not None and keys is not None:
        raise ValueError("Use \"key\" for single key, and \"keys\" for multi-key setup")

    if key is not None:
        if type(source) is list and not type(key) is int:
            raise TypeError("The key must be an integer number for lists, use \"keys\" for multi-key setup")

        if type(source) is list and type(key) is int and (key >= length(source) or key < -length(source)):
            raise ValueError("The given key is not valid to the supplied source")

        if type(source) is dict:
            try:
                hash(key)
            except TypeError:
                raise TypeError("For dictionary, the keys need to be hashable")

    if keys is not None:
        if type(keys) in (int, float):
            raise TypeError("Use \"key\" for single-key setup")

        if not type(keys) is list:
            raise TypeError("pop() accepts multiple keys as a list")
        if type(source) is list:
            for position in keys:
                if not type(position) is int:
                    raise TypeError("Each key must be an integer number for lists")
                elif position >= length(source) or position < -length(source):
                    raise ValueError("The given key is not valid for the source collection")

        if type(source) is dict:
            for position in keys:
                try:
                    hash(position)
                except TypeError:
                    raise TypeError("For dictionaries, the keys need to be hashable")

    if value is not None and values is not None:
        raise ValueError("Use \"value\" for single value, and \"values\" for multi-value setup")

    if values is not None:
        if type(values) in (int, float):
            raise TypeError("Use \"value\" for single-value setup")
        if not type(values) is list:
            raise TypeError("pop() accepts multiple keys as a list")

    if not type(limit) is int:
        raise TypeError("The limit must be an non-negative integer number")
    if limit < 0:
        raise TypeError("The limit must be an non-negative integer number")

    if match not in ("all", "any"):
        raise ValueError("pop() supports \"all\" and \"any\" for matching mode")

    if limit == 0:
        return source

    if length(source) == 0:
        return source

    if key is not None and type(source) is list and type(key) is int:
        key = key + length(source) if key < 0 else key

    if keys is not None and type(source) is list and type(keys) is list:
        normalized_keys = []
        for position in keys:
            position = position + length(source) if position < 0 else position
            if position not in normalized_keys:
                normalized_keys.append(position)
        normalized_keys.sort()
        keys = normalized_keys

    if type(source) is list:
        # when all are None, repeatedly pop elements until empty
        if key is None and keys is None and value is None and values is None:
            count = 0
            while count != limit and length(source) != 0:
                source.pop(-1)
                count += 1
            return source

        # key not None
        if key is not None and keys is None and value is None and values is None:
            source.pop(key)
            return source

        # keys not None
        if key is None and keys is not None and value is None and values is None:
            count = 0
            for position in keys:
                if count == limit:
                    break
                source.pop(position - count)
                count += 1
            return source

        # value not None
        if key is None and keys is None and value is not None and values is None:
            position = 0
            count = 0

            while position < length(source) and count < limit:
                if not equal(source[position], value):
                    position += 1
                else:
                    source.pop(position)
                    count += 1

            return source

        # values not None
        if key is None and keys is None and value is None and values is not None:
            position = 0
            count = 0
            while position < length(source) and count < limit:
                for target in values:
                    if equal(source[position], target):
                        source.pop(position)
                        count += 1
                        break
                else:
                    position += 1

            return source

        # (fixed) key and value pair
        if key is not None and keys is None and value is not None and values is None:
            position = 0
            count = 0
            if match == "all":
                while position < length(source) and count < limit:
                    if position == key and equal(source[position], value):
                        source.pop(position)
                        return source
                    position += 1
                return source

            if match == "any":
                while position - count < length(source) and count < limit:
                    if position == key:
                        source.pop(position - count)
                        position += 1
                        count += 1
                        continue
                    if equal(source[position - count], value):
                        source.pop(position - count)
                        position += 1
                        count += 1
                        continue
                    else:
                        position += 1
            return source

        # (fixed) key and values pair
        if key is not None and keys is None and value is None and values is not None:
            position = 0
            count = 0
            if match == "all":
                while position < length(source) and count < limit:
                    for value in values:
                        if position == key and equal(source[position], value):
                            source.pop(position)
                            return source
                    position += 1
                return source

            if match == "any":
                if length(values) == 0:
                    return pop(source, key = key, limit = limit, match = match)
                while position - count < length(source) and count < limit:
                    for value in values:
                        if position == key:
                            source.pop(position - count)
                            count += 1
                            break
                        if equal(source[position - count], value):
                            source.pop(position - count)
                            count += 1
                            break
                    position += 1
            return source

        # (fixed) keys and value pair
        if key is None and keys is not None and value is not None and values is None:
            position = 0
            count = 0
            if match == "all":
                while position - count < length(source) and count < limit:
                    if position in keys and equal(source[position - count], value):
                        source.pop(position - count)
                        count += 1
                    position += 1
                return source

            if match == "any":
                while position - count < length(source) and count < limit:
                    if position in keys or equal(source[position - count], value):
                        source.pop(position - count)
                        count += 1
                    position += 1
            return source

        # (fixed) keys and values pair
        # keys and values pair
        if key is None and keys is not None and value is None and values is not None:
            position = 0
            count = 0
            while position - count < length(source) and count < limit:
                if match == "all":
                    if position in keys and any(equal(source[position - count], target) for target in values):
                        source.pop(position - count)
                        count += 1

                elif match == "any":
                    if position in keys or any(equal(source[position - count], target) for target in values):
                        source.pop(position - count)
                        count += 1

                position += 1
            return source

    if type(source) is set:
        # both None case
        if value is None and values is None:
            count = 0
            while count < limit and length(source) != 0:
                source.pop()
                count += 1
            return source

        # value not None
        if value is not None and values is None:
            count = 0
            for element in list(source):
                if equal(element, value) and count < limit:
                    source.remove(element)
                    count += 1
                if count >= limit:
                    break
            return source

        # values not None
        if value is None and values is not None:
            count = 0
            for element in list(source):
                if count >= limit:
                    return source

                for target in values:
                    if equal(element, target) and count < limit:
                        source.remove(element)
                        count += 1
                        break
            return source

@overload(source=[list, tuple, dict])
def enumerate(source):
    if type(source) not in (list, tuple, dict):
        raise TypeError("enumerate() only supports list, tuple and dictionary type inputs")

    if length(source) == 0:
        return []
    return list(builtins.enumerate(source))

@overload(source=[list, tuple, dict])
def insert(source, index: int, *values):
    if type(source) not in (list, tuple, dict):
        raise TypeError("insert() only support lists, tuples and dictionaries input")
    if type(index) is not int:
        raise TypeError("The index needs to be an integer")
    if type(index) is int and not 0 <= index <= length(source):
        raise ValueError("The given index is not valid for the source")
    pass

@preserves("source")
def shallowcopy(source):
    return ShallowCopy(copy(source))

