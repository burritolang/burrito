import builtins
import regex
import unicodedata
from stdlib.dispatch import overload

# inspection and indexing
@overload(source=str)
def items(source):
    if not isinstance(source, str):
        raise TypeError("items() requires a valid string to process")

    characters = regex.findall(r"\X", source)
    result = []
    for index, element in enumerate(characters):
        result.append((index, element))
    return result

@overload(value=str)
def length(value):
    if type(value) is not str:
        raise TypeError("length() requires a string input")
    if value == "":
        return 0

    matches = regex.finditer(r"\X", value)
    counts = 0
    for match in matches:
        counts += 1

    return counts

def at(value, index):
    if type(value) is not str:
        raise TypeError("at() requires a string as the source input")
    if type(index) is not int:
        raise TypeError("at() requires an integer key value to process")
    if index < 0:
        index += length(value)
    if index < 0:
        raise IndexError("at() requires a non-negative key value")
    if index >= length(value):
        raise IndexError("The provided key is invalid for the given source")

    matches = regex.finditer(r"\X", value)
    for position, match in enumerate(matches):
        if position == index:
            return match.group()

def slice(value, *indices, start=None, end=None):
    # 1. validate argument types
    if type(value) is not str:
        raise TypeError("slice() requires a string input")
    if not all(type(index) is int for index in indices):
        raise TypeError("slice() requires integer cutting boundaries")
    if start is not None and type(start) is not int:
        raise TypeError("slice() requires start to be an integer or None")
    if end is not None and type(end) is not int:
        raise TypeError("slice() requires end to be an integer or None")

    # 2. calculate length and assign defaults
    text_length = length(value)
    if start is None:
        start = 0
    if end is None:
        end = max(0, text_length - 1)

    # 3. normalize negative boundaries
    if start < 0:
        start += text_length

    if end < 0:
        end += text_length

    normalized_indices = tuple(
        index + text_length if index < 0 else index
        for index in indices
    )

    # 4. validate boundaries against the string
    if text_length != 0:
        if not 0 <= start < text_length:
            raise IndexError("slice() received an invalid starting boundary")
        if not 0 <= end < text_length:
            raise IndexError("slice() received an invalid ending boundary")
        for index in normalized_indices:
            if not 0 <= index < text_length:
                raise IndexError("slice() received an invalid cutting boundary")
    else:
        if start != 0:
            raise IndexError("slice() received an invalid starting boundary")
        if end != 0:
            raise IndexError("slice() received an invalid ending boundary")

    # 5. validate cutting boundaries against the selected range
    lower = min(start, end)
    upper = max(start, end)

    for index in normalized_indices:
        if not lower <= index <= upper:
            raise IndexError(
                "slice() received a cutting boundary outside the selected range"
            )

    # 6. actual slicing algorithm comes next
    characters = regex.findall(r"\X", value)
    if start == 0 and end == 0 and len(characters) == 0:
        return [""]

    if start < end:
        valid_chars = characters[start:end + 1]
    else:
        valid_chars = characters[end:start + 1][::-1]

    result = []
    head = 0

    for index in normalized_indices:
        if head == len(valid_chars):
            break

        # convert the original key into a position in valid_chars
        if start < end:
            position = index - start + 1
        else:
            position = start - index + 1

        # reject out-of-order cutting indices
        if position < head:
            raise ValueError(
                "slice() requires cutting indices to follow the traversal direction"
            )
        # extract the segment and convert it into a string
        result.append("".join(valid_chars[head:position]))

        # move the beginning of the next segment
        head = position

    # append any remaining characters
    if head < len(valid_chars):
        result.append("".join(valid_chars[head:]))

    return result

def split(value, separators, limit=None, *, start=None, end=None, keep="none"):
    if type(value) is not str:
        raise TypeError("split() requires a valid string input to function")
    if type(separators) not in (str, list):
        raise TypeError("The separators can be expressed as a string or a list. Note: when the separator is an empty string or list, split() will return the original input string")
    if type(separators) is list:
        for separator in separators:
            if type(separator) is not str:
                raise TypeError("split() requires each separator to be a string")
    if type(limit) is int and limit <= 0:
        raise ValueError("When provided, split() requires a positive number to limit the maximum number of successful splits")
    if limit is not None and type(limit) is not int:
        raise TypeError("When provided, split() requires an integer number for the number of split limit")
    if start is not None and type(start) is not int:
        raise TypeError("split() requires start to be an integer or None")
    if end is not None and type(end) is not int:
        raise TypeError("split() requires end to be an integer or None")
    if type(keep) is not str:
        raise TypeError("The keep parameter only accepts string input")
    if keep not in ("none", "left", "right"):
        raise ValueError("Use \"none\" to skip the detected separator, and use \"left\" or \"right\" to include the separator at their respective direction")

    text_length = length(value)
    # calculate length and assign defaults
    if start is None:
        start = 0
    if end is None:
        end = max(0, text_length - 1)

    # normalize negative boundaries
    if start < 0:
        start += text_length
    if end < 0:
        end += text_length

    if text_length != 0:
        if not (0 <= start <= text_length - 1):
            raise IndexError("split() received a start key outside the valid text range")
        if not (0 <= end <= text_length - 1):
            raise IndexError("split() received an end key outside the valid text range")
    else:
        if start != 0:
            raise IndexError("split() received an invalid starting boundary")
        if end != 0:
            raise IndexError("split() received an invalid ending boundary")

    if text_length == 0:
        return [""]

    characters = regex.findall(r"\X", value)
    if start < end:
        valid_chars = characters[start:end + 1]
    else:
        valid_chars = characters[end:start + 1][::-1]

    normalized_separators = []
    if type(separators) is str:
        separators = [separators]
    for separator in separators:
        if separator != "":
            normalized_separators.append(separator)

    index = 0
    text_length = len(valid_chars)
    result = []
    string = ""
    split_count = 0

    while index < text_length:
        matched = False

        for separator in normalized_separators:
            separator_length = length(separator)
            if index + separator_length <= text_length:
                if "".join(valid_chars[index:index + separator_length]) == separator:
                    if keep == "none":
                        result.append(string)
                        string = ""
                    elif keep == "left":
                        result.append(string + "".join(valid_chars[index:index + separator_length]))
                        string = ""
                    else:
                        result.append(string)
                        string = "".join(valid_chars[index:index + separator_length])
                    index += separator_length
                    matched = True
                    split_count += 1
                    if split_count == limit:
                        result.append(string + "".join(valid_chars[index:]))
                        return result
                    break

        if matched:
            continue
        string += valid_chars[index]
        index += 1

    result.append(string)
    return result

# searching
def find(value, target, *, occurrence="all", case="sensitive"):
    # input parameters validation
    if type(value) is not str:
        raise TypeError("find() requires a valid string input to function")
    if type(target) is not str:
        raise TypeError("find() requires a valid string target to process")
    if type(occurrence) is str and occurrence != "all":
        raise ValueError("Use occurrence = all to find all occurrence of the target in the input string")
    if type(occurrence) is int and occurrence <= 0:
        raise ValueError("find() requires the occurrence limit needs to be a strictly positive integer")
    if type(occurrence) not in (str, int):
        raise TypeError("find() requires the occurrence limit to be either be a string (\"all\") or a positive integer")
    if type(case) is not str:
        raise TypeError("find() requires the case parameter to accept a string input, either \"sensitive\" or \"insensitive\"")
    if type(case) is str and case not in ("sensitive", "insensitive"):
        raise ValueError("The case parameter only accepts two keys, either \"sensitive\" or \"insensitive\"")

    # return an empty list if the input string is empty
    # or the target is longer than the length of the input
    result = []
    characters = regex.findall(r"\X", value)

    if length(value) == 0 and length(target) != 0:
        return result
    if length(target) == 0:
        count = 0
        for index in range(len(characters)):
            if count == occurrence:
                break

            result.append(index)
            count += 1
        return result

    mapping = []
    string = []
    if case == "insensitive":
        for index in range(length(value)):
            transformed = unicodedata.normalize("NFC", characters[index]).casefold()
            clusters = regex.findall(r"\X", transformed)
            string += clusters

            transformed_length = len(clusters)
            count = 0
            while count < transformed_length:
                mapping.append(index)
                count += 1

        target = unicodedata.normalize("NFC", target).casefold()
    else:
        value = unicodedata.normalize("NFC", value)
        target = unicodedata.normalize("NFC", target)
        string = regex.findall(r"\X", value)
        for index in range(length(value)):
            mapping.append(index)

    if len(string) < length(target):
        return []

    # looping through the entire input string
    input_length = len(string)
    target_length = length(target)
    for index in range(input_length - target_length + 1):
        # check if the current segment is a match
        if "".join(string[index:index + target_length]) == target:
            result.append(mapping[index])
            if type(occurrence) is int and len(result) == occurrence:
                return result

        # if not match, increment the key
        index += 1

    return result

def count(value, target, case="sensitive"):
    # validation input parameters
    if type(value) is not str:
        raise TypeError("count() requires a string to function")
    if type(target) is not str:
        raise TypeError("count() requires a string to search in the input string")
    if type(case) is not str:
        raise TypeError("The case parameter only accepts valid string input")
    if type(case) is str and case not in ("sensitive", "insensitive"):
        raise ValueError("The case parameter only accepts two keys, either \"sensitive\" or \"insensitive\" for case sensitivity")

    counts = 0
    mapping = []

    if case == "sensitive":
        # for case-sensitive case
        target = unicodedata.normalize("NFC", target)
        target = regex.findall(r"\X", target)

        value = unicodedata.normalize("NFC", value)
        characters = regex.findall(r"\X", value)

        mapping = [1] * len(characters)
    else:
        # for case-insensitive case
        value = unicodedata.normalize("NFC", value)
        target = unicodedata.normalize("NFC", target)

        characters = []
        original_characters = regex.findall(r"\X", value)

        for character in original_characters:
            character = unicodedata.normalize("NFC", character).casefold()
            characters.extend(regex.findall(r"\X", character))
            mapping.extend([1] + max(0, length(character) - 1) * [0])

        target = target.casefold()
        target = regex.findall(r"\X", target)

    # check for early return cases
    if len(target) == 0:
        # sum is the total number of valid positions
        # since each valid position is a 1
        return sum(mapping)
    if len(characters) == 0 and len(target) != 0:
        return 0

    # compute the length of each input
    input_length = len(characters)
    target_length = len(target)

    # looping through the entire input string
    for index in range(input_length - target_length + 1):
        end_index = index + target_length
        # check if the current segment is a match
        if (
                mapping[index] == 1
                and (end_index == input_length or mapping[end_index] == 1)
                and characters[index:end_index] == target
        ):
            counts += 1

    return counts

@overload(source=str)
def enumerate(source):
    if type(source) is not str:
        raise TypeError("enumerate() requires a string to function")
    characters = regex.findall(r"\X", source)
    return list(builtins.enumerate(characters))

@overload(value=str)
def contains(value, target, case="sensitive"):
    pass


def startswith(value, prefix, case="sensitive"):
    pass


def endswith(value, suffix, case="sensitive"):
    pass


# transformation
def upper(value):
    pass


def lower(value):
    pass


def trim(value, side="both"):
    pass


def replace(value, old, new, limit=None):
    pass


# structure
def join(values, separator=""):
    pass


# unicode and comparison
def normalize(value, form="NFC"):
    pass


def compare(left, right, mode="canonical", case="sensitive"):
    pass


# semantic text operations
def words(value):
    pass


def sentences(value):
    pass